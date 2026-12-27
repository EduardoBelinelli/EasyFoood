-- 015_entregador_do_pedido.sql: o entregador escolhido fica gravado no pedido.
-- Rode no SQL Editor do Supabase, depois do 007, do 008 e do 011, e ANTES de abrir o
-- sistema com o código novo. Não depende do 014. Pode ser rodado mais de uma vez: não
-- apaga dados.
--
-- ATENÇÃO: quem rodar o 001 ou o 007 de novo precisa rodar este depois. Os dois trazem
-- de volta a regra antiga de pedidos.atualizado_em, e o 001 também tira a permissão
-- dada aqui.

begin;

-- ---------------------------------------------------------------------------
-- 1. COLUNAS E LIGAÇÃO
-- ---------------------------------------------------------------------------

-- O nome é uma cópia do momento da escolha: renomear ou excluir o entregador não muda
-- pedido antigo.
alter table public.pedidos
  add column if not exists entregador_id uuid,
  add column if not exists entregador_nome text;

-- A ligação sai primeiro, porque depende da chave única.
alter table public.pedidos drop constraint if exists pedidos_entregador_fkey;

-- Alvo da ligação que leva loja_id junto.
alter table public.entregadores drop constraint if exists entregadores_loja_id_id_key;
alter table public.entregadores
  add constraint entregadores_loja_id_id_key unique (loja_id, id);

-- Entregador e pedido da mesma loja. Ao excluir o entregador, só entregador_id fica
-- nulo; o nome continua.
alter table public.pedidos add constraint pedidos_entregador_fkey
  foreign key (loja_id, entregador_id)
  references public.entregadores (loja_id, id) on delete set null (entregador_id);

create index if not exists pedidos_entregador_idx
  on public.pedidos (loja_id, entregador_id);

-- A condição do 007, mais a do entregador. Excluir um entregador altera os pedidos
-- antigos dele: sem isto, eles voltariam para os finalizados de hoje no painel.
create or replace trigger pedidos_atualizado_em
  before update on public.pedidos
  for each row
  when (
    old.cliente_id is not distinct from new.cliente_id
    and old.entregador_id is not distinct from new.entregador_id
  )
  execute function public.marcar_atualizado_em();

-- ---------------------------------------------------------------------------
-- 2. SEGURANÇA
-- ---------------------------------------------------------------------------

-- Soma-se ao status, liberado no 001. As regras de linha do 011 já servem para o dono e
-- o funcionário.
grant update (entregador_id, entregador_nome) on table public.pedidos to authenticated;

commit;
