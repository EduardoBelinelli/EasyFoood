-- 016_nome_e_enderecos.sql: nome e endereços favoritos na conta do cliente.
-- Rode no SQL Editor do Supabase, depois do 005, do 007 e do 012, e ANTES de abrir o
-- sistema com o código novo. Pode ser rodado mais de uma vez: não apaga dados.

begin;

-- ---------------------------------------------------------------------------
-- 1. NOME
-- ---------------------------------------------------------------------------

-- Vazia (nulo) até a pessoa dizer como quer ser chamada.
alter table public.clientes add column if not exists nome text;

alter table public.clientes drop constraint if exists clientes_nome_check;
alter table public.clientes add constraint clientes_nome_check check (
  btrim(nome) <> '' and char_length(nome) <= 80
);

-- ---------------------------------------------------------------------------
-- 2. ENDEREÇOS FAVORITOS
-- ---------------------------------------------------------------------------

-- Alvo da ligação que leva loja_id junto.
create unique index if not exists bairros_entrega_loja_id_id_key
  on public.bairros_entrega (loja_id, id);

-- Conta e bairro da mesma loja. Excluir um dos dois apaga o endereço favorito; os
-- pedidos antigos não mudam, porque guardam uma cópia.
create table if not exists public.enderecos_favoritos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null,
  cliente_id uuid not null,
  bairro_id uuid not null,
  rua text not null,
  numero text not null,
  referencia text not null default '',
  usado_em timestamptz not null default now(),
  constraint enderecos_favoritos_cliente_fkey foreign key (loja_id, cliente_id)
    references public.clientes (loja_id, id) on delete cascade,
  constraint enderecos_favoritos_bairro_fkey foreign key (loja_id, bairro_id)
    references public.bairros_entrega (loja_id, id) on delete cascade,
  constraint enderecos_favoritos_rua_check check (
    btrim(rua) <> '' and char_length(rua) <= 120
  ),
  constraint enderecos_favoritos_numero_check check (
    btrim(numero) <> '' and char_length(numero) <= 20
  ),
  constraint enderecos_favoritos_referencia_check check (char_length(referencia) <= 100)
);

-- "Rua A, 10" e " rua a , 10" são o mesmo endereço.
create unique index if not exists enderecos_favoritos_endereco_key
  on public.enderecos_favoritos (
    loja_id, cliente_id, bairro_id, lower(btrim(rua)), lower(btrim(numero))
  );

create index if not exists enderecos_favoritos_bairro_idx
  on public.enderecos_favoritos (loja_id, bairro_id);

-- Chamada depois que o pedido é criado. O endereço que já é favorito só ganha a data de
-- agora (e a referência nova, se veio uma). O novo entra se p_favoritar e se a conta tem
-- menos de 5.
-- Devolve verdadeiro se o endereço está nos favoritos.
create or replace function public.usar_endereco(
  p_loja_id uuid,
  p_cliente_id uuid,
  p_bairro_id uuid,
  p_rua text,
  p_numero text,
  p_referencia text,
  p_favoritar boolean
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  -- Trava a conta: dois pedidos ao mesmo tempo não passam do limite nem se repetem.
  perform 1 from public.clientes
    where id = p_cliente_id and loja_id = p_loja_id
    for no key update;
  if not found then
    return false;
  end if;

  update public.enderecos_favoritos
    set
      usado_em = now(),
      referencia = coalesce(nullif(btrim(p_referencia), ''), referencia)
    where loja_id = p_loja_id
      and cliente_id = p_cliente_id
      and bairro_id = p_bairro_id
      and lower(btrim(rua)) = lower(btrim(p_rua))
      and lower(btrim(numero)) = lower(btrim(p_numero));
  if found then
    return true;
  end if;

  if p_favoritar is not true or (
    select count(*) from public.enderecos_favoritos
      where loja_id = p_loja_id and cliente_id = p_cliente_id
  ) >= 5 then
    return false;
  end if;

  insert into public.enderecos_favoritos (
    loja_id, cliente_id, bairro_id, rua, numero, referencia
  ) values (
    p_loja_id, p_cliente_id, p_bairro_id, btrim(p_rua), btrim(p_numero),
    btrim(coalesce(p_referencia, ''))
  );
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. SEGURANÇA
-- ---------------------------------------------------------------------------

alter table public.enderecos_favoritos enable row level security;

-- Nenhum GRANT para anon e authenticated, de propósito: só o nosso servidor acessa.
revoke all on table public.enderecos_favoritos
  from public, anon, authenticated, service_role;
grant all on table public.enderecos_favoritos to service_role;

revoke all on function public.usar_endereco(
  uuid, uuid, uuid, text, text, text, boolean
) from public, anon, authenticated;
grant execute on function public.usar_endereco(
  uuid, uuid, uuid, text, text, text, boolean
) to service_role;

commit;
