-- 020_usuario_master.sql: o usuário master cria as contas e abre o painel de uma loja.
-- Rode no SQL Editor do Supabase, depois do 019_endereco_da_loja.sql e ANTES de abrir o
-- sistema com o código novo. Pode ser rodado mais de uma vez: não apaga dados.
--
-- ATENÇÃO: quem rodar o 001, o 002, o 004, o 005, o 006, o 008, o 010, o 011, o 017 ou o
-- 019 de novo precisa rodar este por último. Eles trazem de volta regras que não conhecem
-- o master, ou a permissão de criar loja e de mudar o endereço do cardápio.

begin;

-- ---------------------------------------------------------------------------
-- 1. QUEM CRIA LOJA E MUDA O ENDEREÇO DO CARDÁPIO
-- ---------------------------------------------------------------------------

-- Só o nosso servidor, em /master, com a chave secreta. Nem o master faz isso pelo
-- banco. As outras colunas que o dono já mudava continuam liberadas.
revoke insert on table public.lojas from authenticated;
revoke update (slug) on table public.lojas from authenticated;
drop policy if exists lojas_criar on public.lojas;

-- ---------------------------------------------------------------------------
-- 2. A LOJA QUE O MASTER ABRIU
-- ---------------------------------------------------------------------------

-- Uma linha por sessão de login: o computador e o celular podem estar em lojas
-- diferentes. Some junto se o login ou a loja forem apagados.
create table if not exists public.loja_do_master (
  sessao uuid primary key, -- o session_id do login
  usuario_id uuid not null references auth.users (id) on delete cascade,
  loja_id uuid not null references public.lojas (id) on delete cascade
);

alter table public.loja_do_master enable row level security;

revoke all on table public.loja_do_master
  from public, anon, authenticated, service_role;
-- anon e authenticated: nenhum GRANT, de propósito. Quem grava é o nosso servidor.
grant select, insert, update, delete on table public.loja_do_master to service_role;

-- ---------------------------------------------------------------------------
-- 3. AS LOJAS EM QUE A PESSOA AGE COMO DONO
-- ---------------------------------------------------------------------------

-- O dono: a loja dele. O master: só a loja aberta nesta sessão, nunca todas, porque
-- várias consultas do painel não filtram por loja. O papel vem do login e só a chave
-- secreta o grava. É security definer porque ninguém lê loja_do_master. Só responde
-- sobre quem está logado.
create or replace function public.lojas_como_dono()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.lojas
  where dono_id = (select auth.uid())
    and (select auth.jwt()) -> 'app_metadata' ->> 'papel' is distinct from 'master'
  union all
  select loja_id from public.loja_do_master
  where sessao = ((select auth.jwt()) ->> 'session_id')::uuid
    and usuario_id = (select auth.uid())
    and (select auth.jwt()) -> 'app_metadata' ->> 'papel' = 'master';
$$;

revoke all on function public.lojas_como_dono()
  from public, anon, authenticated, service_role;
grant execute on function public.lojas_como_dono() to authenticated;

-- A mesma função do 011: agora, a parte do dono vale também para o master. As regras que
-- já usam minhas_lojas não precisam mudar.
create or replace function public.minhas_lojas()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select public.lojas_como_dono()
  union
  select loja_id from public.funcionarios where usuario_id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- 4. REGRAS QUE ERAM SÓ DO DONO
-- ---------------------------------------------------------------------------

-- O dono_id saiu daqui: ele só servia para a hora em que o dono criava a loja.
drop policy if exists lojas_ler on public.lojas;
create policy lojas_ler on public.lojas
  for select to authenticated
  using (id in (select public.minhas_lojas()));

drop policy if exists lojas_editar on public.lojas;
create policy lojas_editar on public.lojas
  for update to authenticated
  using (id in (select public.lojas_como_dono()))
  with check (id in (select public.lojas_como_dono()));

drop policy if exists bairros_entrega_da_loja on public.bairros_entrega;
create policy bairros_entrega_da_loja on public.bairros_entrega
  for all to authenticated
  using (loja_id in (select public.lojas_como_dono()))
  with check (loja_id in (select public.lojas_como_dono()));

drop policy if exists entregadores_da_loja on public.entregadores;
create policy entregadores_da_loja on public.entregadores
  for all to authenticated
  using (loja_id in (select public.lojas_como_dono()))
  with check (loja_id in (select public.lojas_como_dono()));

drop policy if exists cupons_da_loja on public.cupons;
create policy cupons_da_loja on public.cupons
  for all to authenticated
  using (loja_id in (select public.lojas_como_dono()))
  with check (loja_id in (select public.lojas_como_dono()));

-- ---------------------------------------------------------------------------
-- 5. FOTOS
-- ---------------------------------------------------------------------------

-- As mesmas regras do 011. Só quem age como dono da loja mexe no banner e no logo dela.
drop policy if exists produtos_fotos_trocar on storage.objects;
create policy produtos_fotos_trocar on storage.objects
  for update to authenticated
  using (
    bucket_id = 'produtos'
    and (storage.foldername(name))[1] in (
      select id::text from public.minhas_lojas() as l (id)
    )
    and not exists (
      select 1 from public.lojas l
      where l.id not in (select public.lojas_como_dono())
        and objects.name in (l.banner_caminho, l.logo_caminho)
    )
  )
  with check (
    bucket_id = 'produtos'
    and (storage.foldername(name))[1] in (
      select id::text from public.minhas_lojas() as l (id)
    )
  );

drop policy if exists produtos_fotos_apagar on storage.objects;
create policy produtos_fotos_apagar on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'produtos'
    and (storage.foldername(name))[1] in (
      select id::text from public.minhas_lojas() as l (id)
    )
    and not exists (
      select 1 from public.lojas l
      where l.id not in (select public.lojas_como_dono())
        and objects.name in (l.banner_caminho, l.logo_caminho)
    )
  );

-- ---------------------------------------------------------------------------
-- 6. NÚMEROS DO DASHBOARD
-- ---------------------------------------------------------------------------

-- A mesma função do 017, só para quem age como dono. As permissões dadas no 010
-- continuam valendo.
create or replace function public.numeros_da_loja(
  p_loja_id uuid,
  p_inicio timestamptz
)
returns table (
  pedidos_feitos bigint,
  pedidos_finalizados bigint,
  subtotal_centavos bigint,
  taxa_entrega_centavos bigint,
  total_centavos bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    count(*),
    count(*) filter (where p.status = 'concluido'),
    coalesce(
      sum(p.subtotal_centavos - p.desconto_centavos) filter (where p.status <> 'cancelado'), 0
    ),
    coalesce(sum(p.taxa_entrega_centavos) filter (where p.status <> 'cancelado'), 0),
    coalesce(sum(p.total_centavos) filter (where p.status <> 'cancelado'), 0)
  from public.pedidos p
  where p.loja_id = p_loja_id
    and p.loja_id in (select public.lojas_como_dono())
    and p.pagamento_status = 'pago'
    and p.pago_em >= p_inicio;
$$;

commit;
