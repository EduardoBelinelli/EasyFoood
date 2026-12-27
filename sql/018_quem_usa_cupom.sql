-- 018_quem_usa_cupom.sql: quem pode usar cada cupom, e os cupons que o cliente vê.
-- Rode no SQL Editor do Supabase, depois do 017_cupons.sql e ANTES de abrir o sistema com
-- o código novo. Pode ser rodado mais de uma vez: não apaga dados.
--
-- ATENÇÃO: quem rodar o 017 de novo precisa rodar este depois. Ele traz de volta a
-- conferência do cupom sem olhar quem pode usar.

begin;

-- ---------------------------------------------------------------------------
-- 1. QUEM PODE USAR
-- ---------------------------------------------------------------------------

-- Os cupons que já existem continuam valendo para todos.
alter table public.cupons
  add column if not exists publico text not null default 'todos';

alter table public.cupons drop constraint if exists cupons_publico_check;
alter table public.cupons add constraint cupons_publico_check
  check (publico in ('todos', 'com_conta', 'sem_conta'));

-- ---------------------------------------------------------------------------
-- 2. A REGRA DO CUPOM
-- ---------------------------------------------------------------------------

-- Se esta pessoa já usou o cupom, pela conta ou pelo telefone. Serve para a conferência e
-- para a lista do cliente.
create or replace function public.cupom_ja_usado(
  p_cupom public.cupons,
  p_cliente_id uuid, -- a conta do cliente; nulo para quem compra sem conta
  p_telefone text -- como foi digitado; pode vir vazio
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.pedidos p
      where p.loja_id = p_cupom.loja_id and p.cupom_id = p_cupom.id
        and public.conta_como_uso(p.status, p.pagamento_status, p.criado_em)
        and (
          p.cliente_id = p_cliente_id
          or (
            public.numeros_do_telefone(p_telefone) <> ''
            and public.numeros_do_telefone(p.cliente_telefone)
              = public.numeros_do_telefone(p_telefone)
          )
        )
  );
$$;

-- A mesma função do 017, agora com quem pode usar. Continua sendo a única regra: serve
-- para criar_pedido e para a conferência antes do envio.
-- Devolve {"cupom_id", "codigo", "desconto_centavos"} ou, se recusar, {"erro", ...}.
create or replace function public.conferir_cupom(
  p_slug text,
  p_codigo text, -- maiúsculas e minúsculas tanto faz
  p_subtotal bigint, -- só os produtos, em centavos
  p_cliente_id uuid, -- a conta do cliente; nulo para quem compra sem conta
  p_telefone text -- como foi digitado; pode vir vazio na conferência
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_cupom public.cupons;
  v_com_conta boolean;
begin
  -- "for share": o cupom não muda nem some até o pedido ser gravado.
  select c.* into v_cupom
    from public.cupons c
    join public.lojas l on l.id = c.loja_id
    where l.slug = p_slug and c.codigo = upper(btrim(p_codigo))
    for share of c;
  if not found or not v_cupom.ativo then
    return jsonb_build_object('erro', 'cupom_invalido');
  end if;

  if v_cupom.valido_ate < (now() at time zone 'America/Sao_Paulo')::date then
    return jsonb_build_object('erro', 'cupom_vencido');
  end if;

  -- O id recebido não basta: a conta precisa existir e ser desta loja.
  v_com_conta := exists (
    select 1 from public.clientes
      where id = p_cliente_id and loja_id = v_cupom.loja_id
  );
  if v_cupom.publico = 'com_conta' and not v_com_conta then
    return jsonb_build_object('erro', 'cupom_so_com_conta');
  end if;
  if v_cupom.publico = 'sem_conta' and v_com_conta then
    return jsonb_build_object('erro', 'cupom_so_sem_conta');
  end if;

  -- Vem antes do limite: quem gastou o último uso num pedido que ainda não pagou
  -- precisa saber que o pedido existe.
  if v_cupom.uma_vez_por_cliente
    and public.cupom_ja_usado(v_cupom, p_cliente_id, p_telefone)
  then
    return jsonb_build_object('erro', 'cupom_usado');
  end if;

  if public.usos(v_cupom) >= v_cupom.limite_usos then
    return jsonb_build_object('erro', 'cupom_esgotado');
  end if;

  -- O desconto em reais nunca paga os produtos inteiros. Se o mínimo do cupom for maior
  -- que o desconto, é ele que a pessoa precisa saber.
  if v_cupom.tipo = 'valor' and p_subtotal <= v_cupom.desconto
    and v_cupom.pedido_minimo_centavos <= v_cupom.desconto
  then
    return jsonb_build_object(
      'erro', 'cupom_acima_do_desconto', 'minimo_centavos', v_cupom.desconto
    );
  end if;
  if p_subtotal < v_cupom.pedido_minimo_centavos then
    return jsonb_build_object(
      'erro', 'cupom_abaixo_do_minimo', 'minimo_centavos', v_cupom.pedido_minimo_centavos
    );
  end if;

  return jsonb_build_object(
    'cupom_id', v_cupom.id,
    'codigo', v_cupom.codigo,
    'desconto_centavos', case v_cupom.tipo
      -- Divisão de inteiros: arredonda para baixo.
      when 'porcentagem' then p_subtotal * v_cupom.desconto / 100
      else v_cupom.desconto
    end
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. OS CUPONS QUE O CLIENTE VÊ
-- ---------------------------------------------------------------------------

-- Os que ainda podem ser usados nesta loja: ativos, no prazo e com uso sobrando. O limite
-- e a quantidade de usos ficam aqui dentro: não são da conta do cliente.
create or replace function public.cupons_do_cliente(
  p_slug text,
  p_cliente_id uuid -- a conta do cliente; nulo para quem não entrou
)
returns table (
  codigo text,
  tipo text,
  desconto integer,
  pedido_minimo_centavos integer,
  valido_ate date,
  uma_vez_por_cliente boolean,
  publico text,
  ja_usado boolean -- só nos de uma vez por cliente; nos outros, sempre falso
)
language sql
stable
set search_path = ''
as $$
  select
    c.codigo, c.tipo, c.desconto, c.pedido_minimo_centavos, c.valido_ate,
    c.uma_vez_por_cliente, c.publico,
    c.uma_vez_por_cliente and k.id is not null
      and public.cupom_ja_usado(c, k.id, k.telefone)
  from public.lojas l
  join public.cupons c on c.loja_id = l.id
  left join public.clientes k on k.id = p_cliente_id and k.loja_id = l.id
  where l.slug = p_slug
    and c.ativo
    and (
      c.valido_ate is null
      or c.valido_ate >= (now() at time zone 'America/Sao_Paulo')::date
    )
    and (c.limite_usos is null or public.usos(c) < c.limite_usos)
  order by c.codigo;
$$;

-- ---------------------------------------------------------------------------
-- 4. PERMISSÕES
-- ---------------------------------------------------------------------------

-- Só o nosso servidor, com a chave secreta. A tabela cupons continua com as do 017.
revoke all on function public.cupom_ja_usado(public.cupons, uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.conferir_cupom(text, text, bigint, uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.cupons_do_cliente(text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.cupom_ja_usado(public.cupons, uuid, text)
  to service_role;
grant execute on function public.conferir_cupom(text, text, bigint, uuid, text)
  to service_role;
grant execute on function public.cupons_do_cliente(text, uuid) to service_role;

commit;
