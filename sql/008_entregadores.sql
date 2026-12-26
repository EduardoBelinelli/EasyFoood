-- 008_entregadores.sql: etapa "Saiu para entrega" e cadastro de entregadores.
-- Rode no SQL Editor do Supabase, depois do 007_clientes.sql e ANTES de abrir o
-- sistema com o código novo. Pode ser rodado mais de uma vez: não apaga dados.

begin;

-- ---------------------------------------------------------------------------
-- 1. ETAPA NOVA
-- ---------------------------------------------------------------------------

-- Só aumenta a lista de etapas aceitas: nenhum pedido muda. Qual pedido pode entrar
-- em cada etapa é conferido no servidor, em src/lib/etapas.ts.
alter table public.pedidos drop constraint if exists pedidos_status_check;
alter table public.pedidos add constraint pedidos_status_check check (
  status in (
    'novo', 'em_preparo', 'pronto', 'saiu_para_entrega', 'concluido', 'cancelado'
  )
);

-- ---------------------------------------------------------------------------
-- 2. ENTREGADORES
-- ---------------------------------------------------------------------------

create table if not exists public.entregadores (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas (id),
  nome text not null,
  whatsapp text not null, -- só números, com DDD e sem o 55
  constraint entregadores_nome_check check (
    btrim(nome) <> '' and char_length(nome) <= 60
  ),
  constraint entregadores_whatsapp_check check (whatsapp ~ '^[0-9]{10,11}$'),
  constraint entregadores_loja_id_whatsapp_key unique (loja_id, whatsapp)
);

-- ---------------------------------------------------------------------------
-- 3. SEGURANÇA
-- ---------------------------------------------------------------------------

alter table public.entregadores enable row level security;

revoke all on table public.entregadores
  from public, anon, authenticated, service_role;

-- anon: nenhum GRANT, de propósito. O cliente nunca vê os entregadores.
grant select, insert, update, delete on table public.entregadores to authenticated;
grant all on table public.entregadores to service_role;

drop policy if exists entregadores_da_loja on public.entregadores;
create policy entregadores_da_loja on public.entregadores
  for all to authenticated
  using (loja_id in (select id from public.lojas where dono_id = (select auth.uid())))
  with check (loja_id in (select id from public.lojas where dono_id = (select auth.uid())));

commit;
