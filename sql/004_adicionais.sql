-- 004_adicionais.sql: adicionais e opções dos produtos.
-- Rode no SQL Editor do Supabase, depois do 003_criar_pedido.sql e ANTES de abrir
-- o sistema com o código novo. Pode ser rodado mais de uma vez: não apaga dados.

begin;

-- ---------------------------------------------------------------------------
-- 1. TABELAS
-- ---------------------------------------------------------------------------

create table if not exists public.grupos_opcoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas (id),
  nome text not null,
  minimo integer not null default 0, -- 1 quando o cliente é obrigado a escolher
  maximo integer not null default 1,
  ordem integer not null default 0,
  constraint grupos_opcoes_nome_check check (
    btrim(nome) <> '' and char_length(nome) <= 60
  ),
  constraint grupos_opcoes_minimo_check check (minimo in (0, 1)),
  constraint grupos_opcoes_maximo_check check (maximo between 1 and 20),
  -- Alvo das ligações que levam loja_id junto.
  constraint grupos_opcoes_loja_id_id_key unique (loja_id, id)
);

create table if not exists public.opcoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas (id),
  grupo_id uuid not null,
  nome text not null,
  preco_centavos integer not null default 0,
  disponivel boolean not null default true,
  ordem integer not null default 0,
  constraint opcoes_nome_check check (btrim(nome) <> '' and char_length(nome) <= 60),
  constraint opcoes_preco_check check (preco_centavos >= 0),
  constraint opcoes_grupo_fkey foreign key (loja_id, grupo_id)
    references public.grupos_opcoes (loja_id, id) on delete cascade
);

-- Quais grupos cada produto usa. Excluir um dos lados apaga só a ligação.
create table if not exists public.produto_grupos (
  loja_id uuid not null references public.lojas (id),
  produto_id uuid not null,
  grupo_id uuid not null,
  ordem integer not null default 0,
  constraint produto_grupos_pkey primary key (produto_id, grupo_id),
  constraint produto_grupos_produto_fkey foreign key (loja_id, produto_id)
    references public.produtos (loja_id, id) on delete cascade,
  constraint produto_grupos_grupo_fkey foreign key (loja_id, grupo_id)
    references public.grupos_opcoes (loja_id, id) on delete cascade
);

create index if not exists opcoes_grupo_idx
  on public.opcoes (loja_id, grupo_id, ordem);
create index if not exists produto_grupos_produto_idx
  on public.produto_grupos (loja_id, produto_id);
create index if not exists produto_grupos_grupo_idx
  on public.produto_grupos (loja_id, grupo_id);

-- Cópia do momento do pedido: [{"grupo", "nome", "preco_centavos"}]. O
-- preco_unitario_centavos já é o produto mais as opções.
alter table public.pedido_itens
  add column if not exists opcoes jsonb not null default '[]'
  constraint pedido_itens_opcoes_check check (jsonb_typeof(opcoes) = 'array');

-- ---------------------------------------------------------------------------
-- 2. SEGURANÇA
-- ---------------------------------------------------------------------------

alter table public.grupos_opcoes enable row level security;
alter table public.opcoes enable row level security;
alter table public.produto_grupos enable row level security;

revoke all on table public.grupos_opcoes, public.opcoes, public.produto_grupos
  from public, anon, authenticated, service_role;

-- anon: nenhum GRANT, de propósito. O cliente passa sempre pelo nosso servidor.
grant select, insert, update, delete
  on table public.grupos_opcoes, public.opcoes, public.produto_grupos
  to authenticated;
grant all on table public.grupos_opcoes, public.opcoes, public.produto_grupos
  to service_role;

drop policy if exists grupos_opcoes_da_loja on public.grupos_opcoes;
create policy grupos_opcoes_da_loja on public.grupos_opcoes
  for all to authenticated
  using (loja_id in (select id from public.lojas where dono_id = (select auth.uid())))
  with check (loja_id in (select id from public.lojas where dono_id = (select auth.uid())));

drop policy if exists opcoes_da_loja on public.opcoes;
create policy opcoes_da_loja on public.opcoes
  for all to authenticated
  using (loja_id in (select id from public.lojas where dono_id = (select auth.uid())))
  with check (loja_id in (select id from public.lojas where dono_id = (select auth.uid())));

drop policy if exists produto_grupos_da_loja on public.produto_grupos;
create policy produto_grupos_da_loja on public.produto_grupos
  for all to authenticated
  using (loja_id in (select id from public.lojas where dono_id = (select auth.uid())))
  with check (loja_id in (select id from public.lojas where dono_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- 3. PAINEL
-- ---------------------------------------------------------------------------

-- As duas funções rodam com as permissões do restaurante (security invoker): as
-- regras acima continuam valendo, e a loja de outro dono é recusada.

-- Sem p_id, cria no fim da lista; com p_id, edita. Devolve o id do grupo.
create or replace function public.salvar_grupo(
  p_loja_id uuid,
  p_id uuid,
  p_nome text,
  p_minimo integer,
  p_maximo integer,
  p_opcoes jsonb -- [{"id" ou null, "nome", "preco_centavos"}], na ordem da tela
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_grupo_id uuid := p_id;
  v_opcao jsonb;
  v_ordem integer;
begin
  if jsonb_typeof(p_opcoes) is distinct from 'array' then
    raise exception 'Opções inválidas' using errcode = '22023';
  end if;
  if jsonb_array_length(p_opcoes) not between 1 and 30 then
    raise exception 'O grupo precisa ter de 1 a 30 opções' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.grupos_opcoes (loja_id, nome, minimo, maximo, ordem)
      select p_loja_id, btrim(p_nome), p_minimo, p_maximo, coalesce(max(ordem) + 1, 0)
        from public.grupos_opcoes
        where loja_id = p_loja_id
      returning id into v_grupo_id;
  else
    -- Vem antes das opções: um pedido em andamento termina antes de o grupo mudar.
    update public.grupos_opcoes
      set nome = btrim(p_nome), minimo = p_minimo, maximo = p_maximo
      where id = p_id and loja_id = p_loja_id;
    if not found then
      raise exception 'Grupo não encontrado' using errcode = 'P0002';
    end if;
    delete from public.opcoes
      where loja_id = p_loja_id
        and grupo_id = p_id
        and id not in (
          select (value ->> 'id')::uuid from jsonb_array_elements(p_opcoes)
          where value ->> 'id' is not null
        );
  end if;

  for v_opcao, v_ordem in
    select value, ordinality - 1 from jsonb_array_elements(p_opcoes) with ordinality
  loop
    -- A opção que continua mantém o id e o "disponível".
    update public.opcoes
      set nome = btrim(v_opcao ->> 'nome'),
          preco_centavos = (v_opcao ->> 'preco_centavos')::integer,
          ordem = v_ordem
      where id = (v_opcao ->> 'id')::uuid
        and loja_id = p_loja_id
        and grupo_id = v_grupo_id;
    -- Nova, ou removida em outra tela enquanto esta estava aberta.
    if not found then
      insert into public.opcoes (loja_id, grupo_id, nome, preco_centavos, ordem)
        values (
          p_loja_id, v_grupo_id, btrim(v_opcao ->> 'nome'),
          (v_opcao ->> 'preco_centavos')::integer, v_ordem
        );
    end if;
  end loop;

  return v_grupo_id;
end;
$$;

-- Sem p_id, cria; com p_id, edita. Devolve o id do produto.
create or replace function public.salvar_produto(
  p_loja_id uuid,
  p_id uuid,
  p_nome text,
  p_descricao text,
  p_preco_centavos integer,
  p_categoria_id uuid,
  p_foto_caminho text, -- nulo mantém a foto atual
  p_grupos uuid[] -- nulo mantém os grupos atuais; vazio tira todos
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_produto_id uuid := p_id;
begin
  if p_id is null then
    insert into public.produtos (
      loja_id, nome, descricao, preco_centavos, categoria_id, foto_caminho
    ) values (
      p_loja_id, p_nome, p_descricao, p_preco_centavos, p_categoria_id, p_foto_caminho
    )
    returning id into v_produto_id;
  else
    update public.produtos
      set nome = p_nome,
          descricao = p_descricao,
          preco_centavos = p_preco_centavos,
          categoria_id = p_categoria_id,
          foto_caminho = coalesce(p_foto_caminho, foto_caminho)
      where id = p_id and loja_id = p_loja_id;
    if not found then
      raise exception 'Produto não encontrado' using errcode = 'P0002';
    end if;
  end if;

  if p_grupos is not null then
    delete from public.produto_grupos
      where loja_id = p_loja_id and produto_id = v_produto_id;
    insert into public.produto_grupos (loja_id, produto_id, grupo_id, ordem)
      select p_loja_id, v_produto_id, g.id, min(g.posicao) - 1
        from unnest(p_grupos) with ordinality as g (id, posicao)
        group by g.id;
  end if;

  return v_produto_id;
end;
$$;

revoke all on function public.salvar_grupo(
  uuid, uuid, text, integer, integer, jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.salvar_grupo(
  uuid, uuid, text, integer, integer, jsonb
) to authenticated;

revoke all on function public.salvar_produto(
  uuid, uuid, text, text, integer, uuid, text, uuid[]
) from public, anon, authenticated, service_role;
grant execute on function public.salvar_produto(
  uuid, uuid, text, text, integer, uuid, text, uuid[]
) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. PEDIDO
-- ---------------------------------------------------------------------------

-- A mesma função do 003, agora com as opções de cada item.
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
        select nome, preco_centavos, disponivel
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
