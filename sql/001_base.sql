-- 001_base.sql: tabelas, segurança e tempo real.
-- Rode no SQL Editor do Supabase. Pode ser rodado mais de uma vez: não apaga dados.
-- Dinheiro sempre em centavos (integer).

begin;

-- ---------------------------------------------------------------------------
-- 1. TABELAS
-- ---------------------------------------------------------------------------

-- O dono não tem "on delete": o Supabase recusa apagar um login que ainda tem
-- loja, para ninguém perder cardápio e pedidos sem querer.
create table if not exists public.lojas (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null references auth.users (id),
  nome text not null,
  slug text not null,
  telefone text not null default '',
  endereco text not null default '',
  aberta boolean not null default false,
  aceita_entrega boolean not null default false,
  taxa_entrega_centavos integer not null default 0,
  ultimo_numero integer not null default 0,
  criada_em timestamptz not null default now(),
  constraint lojas_dono_id_key unique (dono_id),
  constraint lojas_slug_key unique (slug),
  constraint lojas_nome_check check (btrim(nome) <> ''),
  constraint lojas_slug_check check (slug ~ '^[a-z0-9-]{3,40}$'),
  constraint lojas_taxa_entrega_check check (taxa_entrega_centavos >= 0),
  constraint lojas_ultimo_numero_check check (ultimo_numero >= 0)
);

create table if not exists public.categorias (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas (id),
  nome text not null,
  ordem integer not null default 0,
  constraint categorias_nome_check check (btrim(nome) <> ''),
  -- Alvo das ligações que levam loja_id junto.
  constraint categorias_loja_id_id_key unique (loja_id, id)
);

create table if not exists public.produtos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas (id),
  categoria_id uuid not null,
  nome text not null,
  descricao text not null default '',
  preco_centavos integer not null,
  foto_caminho text,
  disponivel boolean not null default true,
  ordem integer not null default 0,
  criado_em timestamptz not null default now(),
  constraint produtos_nome_check check (btrim(nome) <> ''),
  constraint produtos_preco_check check (preco_centavos > 0),
  constraint produtos_loja_id_id_key unique (loja_id, id),
  -- Categoria da mesma loja; excluir categoria com produto é bloqueado.
  constraint produtos_categoria_fkey foreign key (loja_id, categoria_id)
    references public.categorias (loja_id, id) on delete restrict
);

create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas (id),
  numero integer not null,
  codigo uuid not null default gen_random_uuid(),
  chave_envio uuid not null,
  cliente_nome text not null,
  cliente_telefone text not null,
  tipo text not null,
  endereco_entrega text,
  observacao text not null default '',
  subtotal_centavos integer not null,
  taxa_entrega_centavos integer not null default 0,
  total_centavos integer not null,
  status text not null default 'novo',
  pagamento_status text not null default 'pendente',
  pago_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint pedidos_loja_id_id_key unique (loja_id, id),
  constraint pedidos_loja_id_numero_key unique (loja_id, numero),
  constraint pedidos_codigo_key unique (codigo),
  constraint pedidos_loja_id_chave_envio_key unique (loja_id, chave_envio),
  constraint pedidos_tipo_check check (tipo in ('retirada', 'entrega')),
  constraint pedidos_endereco_entrega_check check (
    tipo <> 'entrega' or btrim(coalesce(endereco_entrega, '')) <> ''
  ),
  constraint pedidos_valores_check check (
    subtotal_centavos >= 0 and taxa_entrega_centavos >= 0 and total_centavos >= 0
  ),
  constraint pedidos_status_check check (
    status in ('novo', 'em_preparo', 'pronto', 'concluido', 'cancelado')
  ),
  constraint pedidos_pagamento_status_check check (
    pagamento_status in ('pendente', 'pago', 'estornado')
  )
);

create table if not exists public.pedido_itens (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas (id),
  pedido_id uuid not null,
  produto_id uuid,
  -- Cópia do momento do pedido: mudar o cardápio não muda pedido antigo.
  nome text not null,
  preco_unitario_centavos integer not null,
  quantidade integer not null,
  observacao text not null default '',
  constraint pedido_itens_preco_check check (preco_unitario_centavos >= 0),
  constraint pedido_itens_quantidade_check check (quantidade between 1 and 50),
  constraint pedido_itens_pedido_fkey foreign key (loja_id, pedido_id)
    references public.pedidos (loja_id, id) on delete cascade,
  -- Ao excluir o produto, só produto_id fica nulo; loja_id continua.
  constraint pedido_itens_produto_fkey foreign key (loja_id, produto_id)
    references public.produtos (loja_id, id) on delete set null (produto_id)
);

create index if not exists pedidos_loja_data_idx
  on public.pedidos (loja_id, criado_em desc);
create index if not exists produtos_loja_categoria_idx
  on public.produtos (loja_id, categoria_id, ordem);
create index if not exists pedido_itens_pedido_idx
  on public.pedido_itens (loja_id, pedido_id);
create index if not exists pedido_itens_produto_idx
  on public.pedido_itens (loja_id, produto_id);

-- Mantém pedidos.atualizado_em em dia. O painel só pode escrever em status.
create or replace function public.marcar_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create or replace trigger pedidos_atualizado_em
  before update on public.pedidos
  for each row execute function public.marcar_atualizado_em();

-- ---------------------------------------------------------------------------
-- 2. SEGURANÇA
-- ---------------------------------------------------------------------------

alter table public.lojas enable row level security;
alter table public.categorias enable row level security;
alter table public.produtos enable row level security;
alter table public.pedidos enable row level security;
alter table public.pedido_itens enable row level security;

-- Tira tudo primeiro e depois libera só o necessário. Assim o resultado é o
-- mesmo em qualquer projeto, inclusive nos que liberam tabelas sozinhos.
revoke all on table
  public.lojas, public.categorias, public.produtos, public.pedidos, public.pedido_itens
  from public, anon, authenticated, service_role;

-- anon: nenhum GRANT, de propósito. O cliente passa sempre pelo nosso servidor.

-- authenticated: o restaurante logado.
grant usage on schema public to authenticated, service_role;

grant select on table public.lojas to authenticated;
grant insert (
  dono_id, nome, slug, telefone, endereco, aberta, aceita_entrega, taxa_entrega_centavos
) on table public.lojas to authenticated;
grant update (
  nome, slug, telefone, endereco, aberta, aceita_entrega, taxa_entrega_centavos
) on table public.lojas to authenticated;

grant select, insert, update, delete on table public.categorias to authenticated;
grant select, insert, update, delete on table public.produtos to authenticated;

grant select on table public.pedidos to authenticated;
grant update (status) on table public.pedidos to authenticated;

grant select on table public.pedido_itens to authenticated;

-- service_role: nosso servidor, com a chave secreta.
grant all on table
  public.lojas, public.categorias, public.produtos, public.pedidos, public.pedido_itens
  to service_role;

-- Regras de linha: cada restaurante só enxerga a própria loja.
drop policy if exists lojas_ler on public.lojas;
create policy lojas_ler on public.lojas
  for select to authenticated
  using (dono_id = (select auth.uid()));

drop policy if exists lojas_criar on public.lojas;
create policy lojas_criar on public.lojas
  for insert to authenticated
  with check (dono_id = (select auth.uid()));

drop policy if exists lojas_editar on public.lojas;
create policy lojas_editar on public.lojas
  for update to authenticated
  using (dono_id = (select auth.uid()))
  with check (dono_id = (select auth.uid()));

drop policy if exists categorias_da_loja on public.categorias;
create policy categorias_da_loja on public.categorias
  for all to authenticated
  using (loja_id in (select id from public.lojas where dono_id = (select auth.uid())))
  with check (loja_id in (select id from public.lojas where dono_id = (select auth.uid())));

drop policy if exists produtos_da_loja on public.produtos;
create policy produtos_da_loja on public.produtos
  for all to authenticated
  using (loja_id in (select id from public.lojas where dono_id = (select auth.uid())))
  with check (loja_id in (select id from public.lojas where dono_id = (select auth.uid())));

drop policy if exists pedidos_ler on public.pedidos;
create policy pedidos_ler on public.pedidos
  for select to authenticated
  using (loja_id in (select id from public.lojas where dono_id = (select auth.uid())));

drop policy if exists pedidos_editar on public.pedidos;
create policy pedidos_editar on public.pedidos
  for update to authenticated
  using (loja_id in (select id from public.lojas where dono_id = (select auth.uid())))
  with check (loja_id in (select id from public.lojas where dono_id = (select auth.uid())));

drop policy if exists pedido_itens_ler on public.pedido_itens;
create policy pedido_itens_ler on public.pedido_itens
  for select to authenticated
  using (loja_id in (select id from public.lojas where dono_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- 3. TEMPO REAL
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'pedidos'
  ) then
    alter publication supabase_realtime add table public.pedidos;
  end if;
end;
$$;

commit;
