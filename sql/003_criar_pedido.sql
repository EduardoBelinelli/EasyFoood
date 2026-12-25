-- 003_criar_pedido.sql: criação de pedidos, chamada só pelo nosso servidor.
-- Rode no SQL Editor do Supabase, depois do 001_base.sql e do 002_fotos.sql.
-- Pode ser rodado mais de uma vez: não apaga dados.

begin;

alter table public.pedidos add column if not exists cliente_email text;

-- Devolve {"codigo", "total_centavos"} ou, se recusar, {"erro", ...} sem criar nada.
-- O total visto pelo cliente serve só para comparar: preço, taxa e total que são
-- gravados saem sempre do banco.
create or replace function public.criar_pedido(
  p_slug text,
  p_chave_envio uuid,
  p_nome text,
  p_telefone text,
  p_email text,
  p_tipo text,
  p_endereco text,
  p_observacao text,
  p_itens jsonb, -- [{"produto_id", "quantidade", "observacao"}]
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
  v_subtotal bigint := 0;
  v_taxa integer := 0;
  v_total bigint;
begin
  -- Trava a loja até o fim: dois pedidos da mesma loja passam um de cada vez.
  -- É isso que impede número repetido e envio repetido.
  select id, aberta, aceita_entrega, taxa_entrega_centavos into v_loja
    from public.lojas
    where slug = p_slug
    for no key update;
  if not found then
    return jsonb_build_object('erro', 'loja_nao_encontrada');
  end if;

  -- Vem antes das outras conferências: repetir o envio devolve o mesmo pedido,
  -- mesmo que a loja tenha fechado depois.
  select codigo, total_centavos into v_pedido
    from public.pedidos
    where loja_id = v_loja.id and chave_envio = p_chave_envio;
  if found then
    return jsonb_build_object(
      'codigo', v_pedido.codigo, 'total_centavos', v_pedido.total_centavos
    );
  end if;

  if not v_loja.aberta then
    return jsonb_build_object('erro', 'loja_fechada');
  end if;

  if p_chave_envio is null
    or btrim(coalesce(p_nome, '')) = ''
    or btrim(coalesce(p_telefone, '')) = ''
    or coalesce(p_tipo, '') not in ('retirada', 'entrega')
    or (p_tipo = 'entrega' and btrim(coalesce(p_endereco, '')) = '')
  then
    return jsonb_build_object('erro', 'dados_invalidos');
  end if;

  if p_tipo = 'entrega' then
    if not v_loja.aceita_entrega then
      return jsonb_build_object('erro', 'entrega_indisponivel');
    end if;
    v_taxa := v_loja.taxa_entrega_centavos;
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

    v_subtotal := v_subtotal + v_produto.preco_centavos::bigint * v_quantidade;
    v_itens := v_itens || jsonb_build_object(
      'produto_id', v_produto.id,
      'nome', v_produto.nome,
      'preco', v_produto.preco_centavos,
      'quantidade', v_quantidade,
      'observacao', btrim(coalesce(v_item ->> 'observacao', ''))
    );
  end loop;

  v_total := v_subtotal + v_taxa;
  if v_total > 2147483647 then -- maior valor que cabe em integer
    return jsonb_build_object('erro', 'total_alto_demais');
  end if;
  if v_total is distinct from p_total_visto then
    return jsonb_build_object('erro', 'total_mudou', 'total_centavos', v_total);
  end if;

  with loja as (
    update public.lojas set ultimo_numero = ultimo_numero + 1
      where id = v_loja.id
      returning ultimo_numero
  )
  insert into public.pedidos (
    loja_id, numero, chave_envio, cliente_nome, cliente_telefone, cliente_email,
    tipo, endereco_entrega, observacao,
    subtotal_centavos, taxa_entrega_centavos, total_centavos
  )
  select
    v_loja.id, loja.ultimo_numero, p_chave_envio, btrim(p_nome), btrim(p_telefone),
    nullif(btrim(coalesce(p_email, '')), ''),
    p_tipo, case when p_tipo = 'entrega' then btrim(p_endereco) end,
    btrim(coalesce(p_observacao, '')),
    v_subtotal, v_taxa, v_total
  from loja
  returning id, codigo into v_pedido;

  insert into public.pedido_itens (
    loja_id, pedido_id, produto_id, nome, preco_unitario_centavos, quantidade, observacao
  )
  select
    v_loja.id, v_pedido.id, i.produto_id, i.nome, i.preco, i.quantidade, i.observacao
  from jsonb_to_recordset(v_itens) as i (
    produto_id uuid, nome text, preco integer, quantidade integer, observacao text
  );

  return jsonb_build_object('codigo', v_pedido.codigo, 'total_centavos', v_total);
end;
$$;

-- Só o nosso servidor, com a chave secreta, pode criar pedidos.
revoke all on function public.criar_pedido(
  text, uuid, text, text, text, text, text, text, jsonb, bigint
) from public, anon, authenticated;
grant execute on function public.criar_pedido(
  text, uuid, text, text, text, text, text, text, jsonb, bigint
) to service_role;

commit;
