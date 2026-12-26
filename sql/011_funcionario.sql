-- 011_funcionario.sql: um funcionário por loja, com login próprio.
-- Rode no SQL Editor do Supabase, depois do 010_dashboard.sql e ANTES de cadastrar o
-- funcionário. Pode ser rodado mais de uma vez: não apaga dados.
--
-- ATENÇÃO: quem rodar o 001, o 002, o 004, o 008 ou o 010 de novo precisa rodar este
-- por último. Eles trazem de volta regras que só conhecem o dono.

begin;

-- ---------------------------------------------------------------------------
-- 1. TABELA
-- ---------------------------------------------------------------------------

-- A chave é a loja: o banco garante um funcionário só, mesmo com dois cadastros ao
-- mesmo tempo. Excluir o login apaga a linha junto.
create table if not exists public.funcionarios (
  loja_id uuid primary key references public.lojas (id),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  nome text not null,
  email text not null,
  criado_em timestamptz not null default now(),
  constraint funcionarios_usuario_id_key unique (usuario_id),
  constraint funcionarios_nome_check check (
    btrim(nome) <> '' and char_length(nome) <= 60
  ),
  constraint funcionarios_email_check check (btrim(email) <> '')
);

alter table public.funcionarios enable row level security;

revoke all on table public.funcionarios
  from public, anon, authenticated, service_role;

-- O painel só lê. Quem cadastra e exclui é o nosso servidor, com a chave secreta.
grant select on table public.funcionarios to authenticated;
grant select, insert, delete on table public.funcionarios to service_role;

-- ---------------------------------------------------------------------------
-- 2. ONDE A PESSOA TRABALHA
-- ---------------------------------------------------------------------------

-- Lojas de quem está logado, como dono ou funcionário. É security definer porque a
-- regra de lojas depende de funcionarios, e a de funcionarios depende de lojas: sem
-- isso, uma chamaria a outra sem fim. Só responde sobre quem está logado.
create or replace function public.minhas_lojas()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.lojas where dono_id = (select auth.uid())
  union
  select loja_id from public.funcionarios where usuario_id = (select auth.uid());
$$;

revoke all on function public.minhas_lojas()
  from public, anon, authenticated, service_role;
grant execute on function public.minhas_lojas() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. REGRAS DE LINHA
-- ---------------------------------------------------------------------------

-- O dono vê o funcionário da própria loja. O funcionário vê a própria linha, que é a
-- única da loja dele.
drop policy if exists funcionarios_ler on public.funcionarios;
create policy funcionarios_ler on public.funcionarios
  for select to authenticated
  using (loja_id in (select public.minhas_lojas()));

-- lojas: o funcionário só lê. A regra lojas_editar, do 001, continua só do dono. O
-- dono_id fica aqui também: na hora de criar a loja, a função ainda não a enxerga.
drop policy if exists lojas_ler on public.lojas;
create policy lojas_ler on public.lojas
  for select to authenticated
  using (
    dono_id = (select auth.uid())
    or id in (select public.minhas_lojas())
  );

-- O papel vem do login e só a chave secreta o grava. Ele barra também o funcionário
-- excluído, que já não tem linha em funcionarios.
drop policy if exists lojas_criar on public.lojas;
create policy lojas_criar on public.lojas
  for insert to authenticated
  with check (
    dono_id = (select auth.uid())
    and (select auth.jwt()) -> 'app_metadata' ->> 'papel' is distinct from 'funcionario'
    and not exists (
      select 1 from public.funcionarios where usuario_id = (select auth.uid())
    )
  );

drop policy if exists categorias_da_loja on public.categorias;
create policy categorias_da_loja on public.categorias
  for all to authenticated
  using (loja_id in (select public.minhas_lojas()))
  with check (loja_id in (select public.minhas_lojas()));

drop policy if exists produtos_da_loja on public.produtos;
create policy produtos_da_loja on public.produtos
  for all to authenticated
  using (loja_id in (select public.minhas_lojas()))
  with check (loja_id in (select public.minhas_lojas()));

drop policy if exists grupos_opcoes_da_loja on public.grupos_opcoes;
create policy grupos_opcoes_da_loja on public.grupos_opcoes
  for all to authenticated
  using (loja_id in (select public.minhas_lojas()))
  with check (loja_id in (select public.minhas_lojas()));

drop policy if exists opcoes_da_loja on public.opcoes;
create policy opcoes_da_loja on public.opcoes
  for all to authenticated
  using (loja_id in (select public.minhas_lojas()))
  with check (loja_id in (select public.minhas_lojas()));

drop policy if exists produto_grupos_da_loja on public.produto_grupos;
create policy produto_grupos_da_loja on public.produto_grupos
  for all to authenticated
  using (loja_id in (select public.minhas_lojas()))
  with check (loja_id in (select public.minhas_lojas()));

-- pedidos: o 001 já deixa mudar somente a coluna status.
drop policy if exists pedidos_ler on public.pedidos;
create policy pedidos_ler on public.pedidos
  for select to authenticated
  using (loja_id in (select public.minhas_lojas()));

drop policy if exists pedidos_editar on public.pedidos;
create policy pedidos_editar on public.pedidos
  for update to authenticated
  using (loja_id in (select public.minhas_lojas()))
  with check (loja_id in (select public.minhas_lojas()));

drop policy if exists pedido_itens_ler on public.pedido_itens;
create policy pedido_itens_ler on public.pedido_itens
  for select to authenticated
  using (loja_id in (select public.minhas_lojas()));

-- entregadores: o funcionário só lê, para chamar um deles. Esta regra se soma à do
-- 008, que continua só do dono.
drop policy if exists entregadores_ler on public.entregadores;
create policy entregadores_ler on public.entregadores
  for select to authenticated
  using (loja_id in (select public.minhas_lojas()));

-- ---------------------------------------------------------------------------
-- 4. FOTOS
-- ---------------------------------------------------------------------------

drop policy if exists produtos_fotos_ler on storage.objects;
create policy produtos_fotos_ler on storage.objects
  for select to authenticated
  using (
    bucket_id = 'produtos'
    and (storage.foldername(name))[1] in (
      select id::text from public.minhas_lojas() as l (id)
    )
  );

drop policy if exists produtos_fotos_enviar on storage.objects;
create policy produtos_fotos_enviar on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'produtos'
    and (storage.foldername(name))[1] in (
      select id::text from public.minhas_lojas() as l (id)
    )
  );

-- O banner e o logo ficam na mesma pasta das fotos do cardápio. Nas duas regras
-- abaixo, só o dono mexe neles.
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
      where l.dono_id <> (select auth.uid())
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
      where l.dono_id <> (select auth.uid())
        and objects.name in (l.banner_caminho, l.logo_caminho)
    )
  );

-- ---------------------------------------------------------------------------
-- 5. ABRIR E FECHAR A LOJA
-- ---------------------------------------------------------------------------

-- O funcionário não pode alterar a tabela lojas. Esta função muda só a coluna aberta,
-- só da loja em que a pessoa trabalha. Devolve true, ou nulo se não houver loja.
create or replace function public.mudar_aberta(p_aberta boolean)
returns boolean
language sql
security definer
set search_path = ''
as $$
  update public.lojas
    set aberta = p_aberta
    where id in (select public.minhas_lojas())
    returning true;
$$;

revoke all on function public.mudar_aberta(boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.mudar_aberta(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. NÚMEROS DO DASHBOARD
-- ---------------------------------------------------------------------------

-- A mesma função do 010, agora só para o dono: o funcionário lê os pedidos, mas aqui
-- recebe zeros. As permissões dadas lá continuam valendo.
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
    coalesce(sum(p.subtotal_centavos) filter (where p.status <> 'cancelado'), 0),
    coalesce(sum(p.taxa_entrega_centavos) filter (where p.status <> 'cancelado'), 0),
    coalesce(sum(p.total_centavos) filter (where p.status <> 'cancelado'), 0)
  from public.pedidos p
  where p.loja_id = p_loja_id
    and p.loja_id in (
      select id from public.lojas where dono_id = (select auth.uid())
    )
    and p.pagamento_status = 'pago'
    and p.pago_em >= p_inicio;
$$;

commit;
