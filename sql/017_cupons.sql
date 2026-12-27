-- 017_cupons.sql: cupons de desconto de cada loja.
-- Rode no SQL Editor do Supabase, depois do 016_nome_e_enderecos.sql e ANTES de abrir o
-- sistema com o código novo. Pode ser rodado mais de uma vez: não apaga dados.
--
-- ATENÇÃO: quem rodar o 001, o 003, o 004, o 005, o 007, o 010, o 011 ou o 015 de novo
-- precisa rodar este por último. Eles trazem de volta a função criar_pedido sem cupom, a
-- soma do Dashboard sem o desconto ou a regra antiga de pedidos.atualizado_em.

begin;

-- ---------------------------------------------------------------------------
-- 1. TABELAS
-- ---------------------------------------------------------------------------

create table if not exists public.cupons (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas (id),
  codigo text not null,
  tipo text not null,
  desconto integer not null, -- na porcentagem, de 1 a 99; no valor, em centavos
  pedido_minimo_centavos integer not null default 0, -- zero: sem mínimo
  valido_ate date, -- vale até o fim deste dia, no horário de Brasília; nulo: não vence
  limite_usos integer, -- nulo: sem limite
  uma_vez_por_cliente boolean not null default false,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  constraint cupons_codigo_check check (codigo ~ '^[A-Z0-9]{3,20}$'),
  constraint cupons_tipo_check check (tipo in ('porcentagem', 'valor')),
  constraint cupons_desconto_check check (
    desconto > 0 and (tipo <> 'porcentagem' or desconto <= 99)
  ),
  constraint cupons_pedido_minimo_check check (pedido_minimo_centavos >= 0),
  constraint cupons_limite_usos_check check (limite_usos > 0),
  constraint cupons_loja_id_codigo_key unique (loja_id, codigo),
  -- Alvo da ligação que leva loja_id junto.
  constraint cupons_loja_id_id_key unique (loja_id, id)
);

-- O código e o desconto são cópias do momento do pedido: mudar ou excluir o cupom não
-- muda pedido antigo.
alter table public.pedidos
  add column if not exists cupom_id uuid,
  add column if not exists cupom_codigo text,
  add column if not exists desconto_centavos integer not null default 0;

alter table public.pedidos drop constraint if exists pedidos_desconto_check;
alter table public.pedidos add constraint pedidos_desconto_check
  check (desconto_centavos between 0 and subtotal_centavos);

-- Cupom e pedido da mesma loja. Ao excluir o cupom, só cupom_id fica nulo.
alter table public.pedidos drop constraint if exists pedidos_cupom_fkey;
alter table public.pedidos add constraint pedidos_cupom_fkey
  foreign key (loja_id, cupom_id)
  references public.cupons (loja_id, id) on delete set null (cupom_id);

create index if not exists pedidos_cupom_idx on public.pedidos (loja_id, cupom_id);

-- As condições do 007 e do 015, mais a do cupom. Excluir um cupom altera os pedidos
-- antigos dele: sem isto, eles voltariam para os finalizados de hoje no painel.
create or replace trigger pedidos_atualizado_em
  before update on public.pedidos
  for each row
  when (
    old.cliente_id is not distinct from new.cliente_id
    and old.entregador_id is not distinct from new.entregador_id
    and old.cupom_id is not distinct from new.cupom_id
  )
  execute function public.marcar_atualizado_em();

-- ---------------------------------------------------------------------------
-- 2. SEGURANÇA
-- ---------------------------------------------------------------------------

alter table public.cupons enable row level security;

revoke all on table public.cupons from public, anon, authenticated, service_role;

-- anon: nenhum GRANT, de propósito. O cliente passa sempre pelo nosso servidor.
grant select, insert, update, delete on table public.cupons to authenticated;
grant all on table public.cupons to service_role;

-- Só o dono. O funcionário vê o desconto no pedido, mas não os cupons.
drop policy if exists cupons_da_loja on public.cupons;
create policy cupons_da_loja on public.cupons
  for all to authenticated
  using (loja_id in (select id from public.lojas where dono_id = (select auth.uid())))
  with check (loja_id in (select id from public.lojas where dono_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- 3. USOS
-- ---------------------------------------------------------------------------

-- O que conta como uso: pedido pago, ou pendente criado há menos de 30 minutos. O
-- cancelado devolve o uso.
create or replace function public.conta_como_uso(
  p_status text,
  p_pagamento text,
  p_criado_em timestamptz
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_status <> 'cancelado' and (
    p_pagamento = 'pago'
    or (p_pagamento = 'pendente' and p_criado_em > now() - interval '30 minutes')
  );
$$;

-- Quantas vezes o cupom foi usado. O painel lê como se fosse uma coluna de cupons.
-- Roda com as permissões de quem chama: as regras de linha de pedidos continuam valendo.
create or replace function public.usos(p_cupom public.cupons)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)
    from public.pedidos p
    where p.loja_id = p_cupom.loja_id and p.cupom_id = p_cupom.id
      and public.conta_como_uso(p.status, p.pagamento_status, p.criado_em);
$$;

revoke all on function public.conta_como_uso(text, text, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.usos(public.cupons)
  from public, anon, authenticated, service_role;
grant execute on function public.conta_como_uso(text, text, timestamptz)
  to authenticated, service_role;
grant execute on function public.usos(public.cupons) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. A REGRA DO CUPOM
-- ---------------------------------------------------------------------------

-- Só os números, sem a máscara e sem o 55 do Brasil, para comparar dois telefones. O 55
-- só sai quando sobra número ou quando veio o "+", porque 55 também é o DDD de Santa
-- Maria, no Rio Grande do Sul. É a mesma regra de src/lib/telefone.ts.
create or replace function public.numeros_do_telefone(p_telefone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_telefone like '%+%' or length(n) > 11 then regexp_replace(n, '^55', '')
    else n
  end
  from (select regexp_replace(p_telefone, '[^0-9]', '', 'g')) as t (n);
$$;

-- Diz se o cupom vale para esta loja, estes produtos e esta pessoa, e quanto desconta.
-- É a única regra: serve para criar_pedido e para a conferência antes do envio.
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
  v_telefone text := public.numeros_do_telefone(p_telefone);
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

  -- Vem antes do limite: quem gastou o último uso num pedido que ainda não pagou
  -- precisa saber que o pedido existe.
  if v_cupom.uma_vez_por_cliente and exists (
    select 1 from public.pedidos p
      where p.loja_id = v_cupom.loja_id and p.cupom_id = v_cupom.id
        and public.conta_como_uso(p.status, p.pagamento_status, p.criado_em)
        and (
          p.cliente_id = p_cliente_id
          or (
            v_telefone <> ''
            and public.numeros_do_telefone(p.cliente_telefone) = v_telefone
          )
        )
  ) then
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

-- Só o nosso servidor, com a chave secreta.
revoke all on function public.numeros_do_telefone(text)
  from public, anon, authenticated, service_role;
revoke all on function public.conferir_cupom(text, text, bigint, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.numeros_do_telefone(text) to service_role;
grant execute on function public.conferir_cupom(text, text, bigint, uuid, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- 5. PEDIDO
-- ---------------------------------------------------------------------------

-- A versão do 007. Sem apagar, ficariam duas.
drop function if exists public.criar_pedido(
  text, uuid, text, text, uuid, text, jsonb, text, jsonb, bigint
);

-- A mesma função do 007, agora com o cupom.
-- Devolve {"codigo", "total_centavos", "na_conta"} ou, se recusar, {"erro", ...} sem
-- criar nada.
-- O total visto pelo cliente serve só para comparar: preço, taxa, desconto e total que
-- são gravados saem sempre do banco.
create or replace function public.criar_pedido(
  p_slug text,
  p_chave_envio uuid,
  p_nome text,
  p_telefone text,
  p_cliente_id uuid, -- a conta do cliente; nulo para quem compra sem conta
  p_tipo text,
  p_endereco jsonb, -- {"bairro_id", "rua", "numero", "complemento", "referencia"}
  p_observacao text,
  p_itens jsonb, -- [{"produto_id", "quantidade", "observacao", "opcoes": [ids]}]
  p_total_visto bigint,
  p_cupom text default null -- o código digitado; nulo para quem não tem cupom
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_loja record;
  v_pedido record;
  v_produto record;
  v_item jsonb;
  v_itens jsonb := '[]'; -- com o nome e o preço lidos do banco
  v_quantidade integer;
  v_grupo record;
  v_opcao record;
  v_escolhidas uuid[]; -- o que o cliente mandou neste item
  v_opcoes jsonb; -- cópia das escolhas, lida do banco
  v_no_grupo integer;
  v_preco bigint; -- produto mais as opções
  v_subtotal bigint := 0;
  v_bairro record;
  v_rua text;
  v_numero text;
  v_endereco text; -- na retirada, ficam nulos
  v_nome_bairro text;
  v_referencia text;
  v_taxa integer := 0;
  v_total bigint;
  v_cliente_id uuid; -- fica nulo se a conta não for desta loja
  v_cupom jsonb; -- fica nulo sem cupom
  v_desconto integer := 0;
begin
  -- Trava a loja até o fim: dois pedidos da mesma loja passam um de cada vez.
  -- É isso que impede número repetido e envio repetido.
  select id, aberta, aceita_entrega, pedido_minimo_centavos into v_loja
    from public.lojas
    where slug = p_slug
    for no key update;
  if not found then
    return jsonb_build_object('erro', 'loja_nao_encontrada');
  end if;

  -- Vem antes das outras conferências: repetir o envio devolve o mesmo pedido,
  -- mesmo que a loja tenha fechado depois.
  select codigo, total_centavos, cliente_id into v_pedido
    from public.pedidos
    where loja_id = v_loja.id and chave_envio = p_chave_envio;
  if found then
    return jsonb_build_object(
      'codigo', v_pedido.codigo, 'total_centavos', v_pedido.total_centavos,
      'na_conta', v_pedido.cliente_id is not null
    );
  end if;

  if not v_loja.aberta then
    return jsonb_build_object('erro', 'loja_fechada');
  end if;

  if p_chave_envio is null
    or btrim(coalesce(p_nome, '')) = ''
    or btrim(coalesce(p_telefone, '')) = ''
    or coalesce(p_tipo, '') not in ('retirada', 'entrega')
  then
    return jsonb_build_object('erro', 'dados_invalidos');
  end if;

  if p_tipo = 'entrega' then
    if not v_loja.aceita_entrega then
      return jsonb_build_object('erro', 'entrega_indisponivel');
    end if;

    v_rua := btrim(coalesce(p_endereco ->> 'rua', ''));
    v_numero := btrim(coalesce(p_endereco ->> 'numero', ''));
    if v_rua = '' or v_numero = ''
      or (p_endereco ->> 'bairro_id' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') is not true
    then
      return jsonb_build_object('erro', 'dados_invalidos');
    end if;

    -- "for share": a taxa não muda nem o bairro some até o pedido ser gravado.
    select nome, taxa_centavos, ativo into v_bairro
      from public.bairros_entrega
      where id = (p_endereco ->> 'bairro_id')::uuid and loja_id = v_loja.id
      for share;
    if not found or not v_bairro.ativo then
      return jsonb_build_object('erro', 'bairro_indisponivel');
    end if;

    v_taxa := v_bairro.taxa_centavos;
    v_nome_bairro := v_bairro.nome;
    v_referencia := nullif(btrim(coalesce(p_endereco ->> 'referencia', '')), '');
    -- "Rua das Flores, 123, apto 4 - Centro"
    v_endereco := concat_ws(
      ', ', v_rua, v_numero, nullif(btrim(coalesce(p_endereco ->> 'complemento', '')), '')
    ) || ' - ' || v_nome_bairro;
  end if;

  if jsonb_typeof(p_itens) is distinct from 'array' then
    return jsonb_build_object('erro', 'itens_invalidos');
  end if;
  if jsonb_array_length(p_itens) not between 1 and 50 then
    return jsonb_build_object('erro', 'itens_invalidos');
  end if;

  for v_item in select value from jsonb_array_elements(p_itens) loop
    if (v_item ->> 'quantidade' ~ '^([1-9]|[1-4][0-9]|50)$') is not true
      or (v_item ->> 'produto_id' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') is not true
    then
      return jsonb_build_object('erro', 'itens_invalidos');
    end if;
    v_quantidade := (v_item ->> 'quantidade')::integer;

    if jsonb_typeof(coalesce(v_item -> 'opcoes', '[]')) <> 'array' then
      return jsonb_build_object('erro', 'itens_invalidos');
    end if;
    if exists (
      select 1 from jsonb_array_elements_text(coalesce(v_item -> 'opcoes', '[]'))
      where (value ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') is not true
    ) then
      return jsonb_build_object('erro', 'itens_invalidos');
    end if;
    select coalesce(array_agg(value::uuid), '{}') into v_escolhidas
      from jsonb_array_elements_text(coalesce(v_item -> 'opcoes', '[]'));

    -- "for share": o preço não muda nem o produto some até o pedido ser gravado.
    select id, nome, preco_centavos, disponivel into v_produto
      from public.produtos
      where id = (v_item ->> 'produto_id')::uuid and loja_id = v_loja.id
      for share;
    if not found then
      return jsonb_build_object('erro', 'produto_nao_encontrado');
    end if;
    if not v_produto.disponivel then
      return jsonb_build_object('erro', 'produto_esgotado', 'nome', v_produto.nome);
    end if;

    -- Passa por todos os grupos do produto, inclusive os que o cliente não mandou.
    -- O "for share" acima já impede que o produto ganhe ou perca grupos.
    v_preco := v_produto.preco_centavos;
    v_opcoes := '[]';
    for v_grupo in
      select g.id, g.nome, g.minimo, g.maximo
        from public.grupos_opcoes g
        join public.produto_grupos pg on pg.loja_id = g.loja_id and pg.grupo_id = g.id
        where pg.loja_id = v_loja.id and pg.produto_id = v_produto.id
        order by g.ordem, g.id
        for share
    loop
      v_no_grupo := 0;
      for v_opcao in
        select id, nome, preco_centavos, disponivel
          from public.opcoes
          where loja_id = v_loja.id and grupo_id = v_grupo.id and id = any (v_escolhidas)
          order by ordem, id
          for share
      loop
        if not v_opcao.disponivel then
          return jsonb_build_object('erro', 'opcao_esgotada', 'nome', v_opcao.nome);
        end if;
        v_no_grupo := v_no_grupo + 1;
        v_preco := v_preco + v_opcao.preco_centavos;
        v_opcoes := v_opcoes || jsonb_build_object(
          'id', v_opcao.id,
          'grupo', v_grupo.nome,
          'nome', v_opcao.nome,
          'preco_centavos', v_opcao.preco_centavos
        );
      end loop;
      if v_no_grupo not between v_grupo.minimo and v_grupo.maximo then
        return jsonb_build_object('erro', 'opcoes_invalidas', 'nome', v_produto.nome);
      end if;
    end loop;
    -- Sobrou alguma: é repetida, de outra loja ou de um grupo que o produto não usa.
    if jsonb_array_length(v_opcoes) <> cardinality(v_escolhidas) then
      return jsonb_build_object('erro', 'opcoes_invalidas', 'nome', v_produto.nome);
    end if;

    v_subtotal := v_subtotal + v_preco * v_quantidade;
    v_itens := v_itens || jsonb_build_object(
      'produto_id', v_produto.id,
      'nome', v_produto.nome,
      'preco', v_preco,
      'opcoes', v_opcoes,
      'quantidade', v_quantidade,
      'observacao', btrim(coalesce(v_item ->> 'observacao', ''))
    );
  end loop;

  -- O mínimo vale só para entrega e não conta a taxa.
  if p_tipo = 'entrega' and v_subtotal < v_loja.pedido_minimo_centavos then
    return jsonb_build_object(
      'erro', 'abaixo_do_minimo', 'minimo_centavos', v_loja.pedido_minimo_centavos
    );
  end if;

  -- A loja já está travada: dois pedidos ao mesmo tempo não passam do limite de usos.
  if btrim(coalesce(p_cupom, '')) <> '' then
    v_cupom := public.conferir_cupom(
      p_slug, p_cupom, v_subtotal, p_cliente_id, p_telefone
    );
    if v_cupom ? 'erro' then
      return v_cupom;
    end if;
    v_desconto := (v_cupom ->> 'desconto_centavos')::integer;
  end if;

  v_total := v_subtotal - v_desconto + v_taxa;
  if v_total > 2147483647 then -- maior valor que cabe em integer
    return jsonb_build_object('erro', 'total_alto_demais');
  end if;
  if v_total is distinct from p_total_visto then
    return jsonb_build_object('erro', 'total_mudou', 'total_centavos', v_total);
  end if;

  -- "for key share": a conta não some até o pedido ser gravado.
  select id into v_cliente_id
    from public.clientes
    where id = p_cliente_id and loja_id = v_loja.id
    for key share;

  with loja as (
    update public.lojas set ultimo_numero = ultimo_numero + 1
      where id = v_loja.id
      returning ultimo_numero
  )
  insert into public.pedidos (
    loja_id, numero, chave_envio, cliente_nome, cliente_telefone, cliente_id,
    tipo, endereco_entrega, entrega_bairro, entrega_referencia, observacao,
    subtotal_centavos, taxa_entrega_centavos, total_centavos,
    cupom_id, cupom_codigo, desconto_centavos
  )
  select
    v_loja.id, loja.ultimo_numero, p_chave_envio, btrim(p_nome), btrim(p_telefone),
    v_cliente_id,
    p_tipo, v_endereco, v_nome_bairro, v_referencia,
    btrim(coalesce(p_observacao, '')),
    v_subtotal, v_taxa, v_total,
    (v_cupom ->> 'cupom_id')::uuid, v_cupom ->> 'codigo', v_desconto
  from loja
  returning id, codigo into v_pedido;

  insert into public.pedido_itens (
    loja_id, pedido_id, produto_id, nome, preco_unitario_centavos, quantidade, observacao,
    opcoes
  )
  select
    v_loja.id, v_pedido.id, i.produto_id, i.nome, i.preco, i.quantidade, i.observacao,
    i.opcoes
  from jsonb_to_recordset(v_itens) as i (
    produto_id uuid, nome text, preco integer, quantidade integer, observacao text,
    opcoes jsonb
  );

  return jsonb_build_object(
    'codigo', v_pedido.codigo, 'total_centavos', v_total,
    'na_conta', v_cliente_id is not null
  );
end;
$$;

-- Só o nosso servidor, com a chave secreta, pode criar pedidos.
revoke all on function public.criar_pedido(
  text, uuid, text, text, uuid, text, jsonb, text, jsonb, bigint, text
) from public, anon, authenticated;
grant execute on function public.criar_pedido(
  text, uuid, text, text, uuid, text, jsonb, text, jsonb, bigint, text
) to service_role;

-- ---------------------------------------------------------------------------
-- 6. NÚMEROS DO DASHBOARD
-- ---------------------------------------------------------------------------

-- A mesma função do 011, só para o dono. O total da loja agora é o subtotal menos o
-- desconto: assim, loja mais entregas continua igual ao total geral. As permissões dadas
-- no 010 continuam valendo.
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
    and p.loja_id in (
      select id from public.lojas where dono_id = (select auth.uid())
    )
    and p.pagamento_status = 'pago'
    and p.pago_em >= p_inicio;
$$;

commit;
