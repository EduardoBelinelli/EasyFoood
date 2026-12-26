-- 007_clientes.sql: conta do cliente por telefone e fim do e-mail do cliente.
-- Rode no SQL Editor do Supabase, depois do 006_visual_loja.sql e ANTES de abrir o
-- sistema com o código novo. Pode ser rodado mais de uma vez.
--
-- ATENÇÃO: apaga de vez os e-mails dos clientes já gravados nos pedidos. O resto dos
-- pedidos continua.
--
-- ATENÇÃO: quem rodar o 001, o 003, o 004 ou o 005 de novo precisa rodar este depois.
-- O 003 traz de volta a coluna do e-mail; o 003, o 004 e o 005, a versão antiga da
-- função criar_pedido; e o 001, a regra antiga de pedidos.atualizado_em.

begin;

-- ---------------------------------------------------------------------------
-- 1. TABELAS
-- ---------------------------------------------------------------------------

-- A conta vale para uma loja só: o mesmo telefone em outra loja é outra conta.
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas (id),
  telefone text not null, -- só números, com DDD e sem o 55
  criado_em timestamptz not null default now(),
  constraint clientes_telefone_check check (telefone ~ '^[0-9]{10,11}$'),
  constraint clientes_loja_id_telefone_key unique (loja_id, telefone),
  -- Alvo da ligação que leva loja_id junto.
  constraint clientes_loja_id_id_key unique (loja_id, id)
);

alter table public.pedidos add column if not exists cliente_id uuid;
alter table public.pedidos drop column if exists cliente_email;

-- Conta e pedido da mesma loja. Ao excluir a conta, só cliente_id fica nulo.
alter table public.pedidos drop constraint if exists pedidos_cliente_fkey;
alter table public.pedidos add constraint pedidos_cliente_fkey
  foreign key (loja_id, cliente_id)
  references public.clientes (loja_id, id) on delete set null (cliente_id);

create index if not exists pedidos_cliente_data_idx
  on public.pedidos (loja_id, cliente_id, criado_em desc);

-- Ligar um pedido a uma conta, ou excluir a conta, não é novidade para a loja: sem
-- isto, pedidos antigos voltariam para os finalizados de hoje no painel.
create or replace trigger pedidos_atualizado_em
  before update on public.pedidos
  for each row
  when (old.cliente_id is not distinct from new.cliente_id)
  execute function public.marcar_atualizado_em();

-- ---------------------------------------------------------------------------
-- 2. SEGURANÇA
-- ---------------------------------------------------------------------------

alter table public.clientes enable row level security;

-- Nenhum GRANT para anon e authenticated, de propósito: só o nosso servidor acessa.
revoke all on table public.clientes from public, anon, authenticated, service_role;
grant all on table public.clientes to service_role;

-- ---------------------------------------------------------------------------
-- 3. PEDIDO
-- ---------------------------------------------------------------------------

-- As versões do 003, do 004 e do 005. Sem apagar, ficariam duas.
drop function if exists public.criar_pedido(
  text, uuid, text, text, text, text, text, text, jsonb, bigint
);
drop function if exists public.criar_pedido(
  text, uuid, text, text, text, text, jsonb, text, jsonb, bigint
);

-- A mesma função do 005, sem o e-mail, com a conta do cliente e com o id de cada
-- opção guardado no pedido.
-- Devolve {"codigo", "total_centavos", "na_conta"} ou, se recusar, {"erro", ...} sem
-- criar nada.
-- O total visto pelo cliente serve só para comparar: preço, taxa e total que são
-- gravados saem sempre do banco.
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
  p_total_visto bigint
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

  v_total := v_subtotal + v_taxa;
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
    subtotal_centavos, taxa_entrega_centavos, total_centavos
  )
  select
    v_loja.id, loja.ultimo_numero, p_chave_envio, btrim(p_nome), btrim(p_telefone),
    v_cliente_id,
    p_tipo, v_endereco, v_nome_bairro, v_referencia,
    btrim(coalesce(p_observacao, '')),
    v_subtotal, v_taxa, v_total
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
  text, uuid, text, text, uuid, text, jsonb, text, jsonb, bigint
) from public, anon, authenticated;
grant execute on function public.criar_pedido(
  text, uuid, text, text, uuid, text, jsonb, text, jsonb, bigint
) to service_role;

commit;
