-- 009_foto_opcoes.sql: foto e descrição nos adicionais e opções.
-- Rode no SQL Editor do Supabase, depois do 008_entregadores.sql e ANTES de abrir o
-- sistema com o código novo. Pode ser rodado mais de uma vez: não apaga dados.
--
-- ATENÇÃO: quem rodar o 004 de novo precisa rodar o 005, o 007 e este depois, nessa
-- ordem. O 004 traz de volta a versão antiga das funções criar_pedido e salvar_grupo.

begin;

-- ---------------------------------------------------------------------------
-- 1. COLUNAS
-- ---------------------------------------------------------------------------

alter table public.opcoes
  add column if not exists descricao text not null default ''
  constraint opcoes_descricao_check check (char_length(descricao) <= 200);

-- A foto fica no bucket "produtos", na pasta {loja_id}, que o 002 já protege.
alter table public.opcoes add column if not exists foto_caminho text;

-- ---------------------------------------------------------------------------
-- 2. PAINEL
-- ---------------------------------------------------------------------------

-- A mesma função do 004, agora com a descrição de cada opção. As permissões dadas
-- lá continuam valendo. A foto é gravada à parte: esta função nunca mexe nela.
create or replace function public.salvar_grupo(
  p_loja_id uuid,
  p_id uuid,
  p_nome text,
  p_minimo integer,
  p_maximo integer,
  -- [{"id" ou null, "nome", "preco_centavos", "descricao"}], na ordem da tela.
  -- Sem "descricao", continua a que já está gravada.
  p_opcoes jsonb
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
    -- A opção que continua mantém o id, a foto e o "disponível".
    update public.opcoes
      set nome = btrim(v_opcao ->> 'nome'),
          descricao = coalesce(btrim(v_opcao ->> 'descricao'), descricao),
          preco_centavos = (v_opcao ->> 'preco_centavos')::integer,
          ordem = v_ordem
      where id = (v_opcao ->> 'id')::uuid
        and loja_id = p_loja_id
        and grupo_id = v_grupo_id;
    -- Nova, ou removida em outra tela enquanto esta estava aberta.
    if not found then
      insert into public.opcoes (
        loja_id, grupo_id, nome, descricao, preco_centavos, ordem
      ) values (
        p_loja_id, v_grupo_id, btrim(v_opcao ->> 'nome'),
        coalesce(btrim(v_opcao ->> 'descricao'), ''),
        (v_opcao ->> 'preco_centavos')::integer, v_ordem
      );
    end if;
  end loop;

  return v_grupo_id;
end;
$$;

commit;
