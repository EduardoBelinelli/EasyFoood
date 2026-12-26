-- 010_dashboard.sql: números da página Dashboard do painel.
-- Rode no SQL Editor do Supabase, depois do 009_foto_opcoes.sql e ANTES de abrir o
-- Dashboard. Pode ser rodado mais de uma vez: não apaga dados.

begin;

-- ---------------------------------------------------------------------------
-- 1. BUSCA POR DATA DE PAGAMENTO
-- ---------------------------------------------------------------------------

create index if not exists pedidos_loja_pago_em_idx
  on public.pedidos (loja_id, pago_em);

-- ---------------------------------------------------------------------------
-- 2. NÚMEROS DA LOJA
-- ---------------------------------------------------------------------------

-- Só leitura. Devolve sempre uma linha, em centavos, e zeros se não houver pedido.
-- Roda com as permissões de quem chama: as regras de linha de pedidos continuam
-- valendo, e pedir os números de outra loja devolve zeros.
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
    and p.pagamento_status = 'pago'
    and p.pago_em >= p_inicio;
$$;

-- Só o restaurante logado pode chamar.
revoke all on function public.numeros_da_loja(uuid, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.numeros_da_loja(uuid, timestamptz) to authenticated;

commit;
