"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import {
  ERRO_CATEGORIA_COM_PRODUTOS,
  type Categoria,
  type Grupo,
  type Produto,
} from "@/lib/cardapio";
import { ERRO_SALVAR } from "../loja/mensagens";
import { excluirCategoria, moverCategoria, type Resultado } from "./acoes";
import { FormularioCategoria } from "./formulario-categoria";
import { FormularioProduto, usaGrupo } from "./formulario-produto";
import { LinhaProduto } from "./linha-produto";

type Aberta =
  | { tipo: "categoria"; categoria: Categoria | null; antesDoProduto?: boolean }
  | { tipo: "produto"; produto: Produto | null };

type Props = { categorias: Categoria[]; produtos: Produto[]; grupos: Grupo[] };

export function Cardapio({ categorias, produtos, grupos }: Props) {
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const fechar = () => setAberta(null);

  function adicionarProduto() {
    setAberta(
      categorias.length > 0
        ? { tipo: "produto", produto: null }
        : { tipo: "categoria", categoria: null, antesDoProduto: true },
    );
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap gap-2">
        <button type="button" className="botao" onClick={adicionarProduto}>
          Adicionar produto
        </button>
        <button
          type="button"
          className="botao-leve border border-stone-400"
          onClick={() => setAberta({ tipo: "categoria", categoria: null })}
        >
          Nova categoria
        </button>
      </div>

      {categorias.length === 0 && (
        <p className="cartao text-stone-600">Seu cardápio está vazio.</p>
      )}
      <div className="flex flex-col gap-4">
        {categorias.map((categoria, posicao) => {
          const daCategoria = produtos.filter(
            (produto) => produto.categoria_id === categoria.id,
          );
          return (
            <SecaoCategoria
              key={categoria.id}
              categoria={categoria}
              primeira={posicao === 0}
              ultima={posicao === categorias.length - 1}
              temProdutos={daCategoria.length > 0}
              aoRenomear={() => setAberta({ tipo: "categoria", categoria })}
            >
              {daCategoria.map((produto) => (
                <LinhaProduto
                  key={produto.id}
                  produto={produto}
                  grupos={grupos
                    .filter((grupo) => usaGrupo(produto, grupo))
                    .map(({ nome }) => nome)}
                  aoEditar={() => setAberta({ tipo: "produto", produto })}
                />
              ))}
            </SecaoCategoria>
          );
        })}
      </div>

      {aberta?.tipo === "categoria" && (
        <FormularioCategoria
          categoria={aberta.categoria}
          aviso={
            aberta.antesDoProduto
              ? "Crie uma categoria para começar, como Lanches ou Bebidas."
              : undefined
          }
          aoSalvar={() =>
            setAberta(
              aberta.antesDoProduto ? { tipo: "produto", produto: null } : null,
            )
          }
          aoFechar={fechar}
        />
      )}
      {aberta?.tipo === "produto" && (
        <FormularioProduto
          produto={aberta.produto}
          categorias={categorias}
          grupos={grupos}
          aoFechar={fechar}
        />
      )}
    </>
  );
}

type PropsSecao = {
  categoria: Categoria;
  primeira: boolean;
  ultima: boolean;
  temProdutos: boolean;
  aoRenomear: () => void;
  children: ReactNode;
};

function SecaoCategoria({
  categoria,
  primeira,
  ultima,
  temProdutos,
  aoRenomear,
  children,
}: PropsSecao) {
  const { id, nome } = categoria;
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();

  function executar(acao: () => Promise<Resultado>) {
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await acao();
        if (!resposta.ok) setErro(resposta.erro);
      } catch (falha) {
        unstable_rethrow(falha);
        setErro(ERRO_SALVAR);
      }
    });
  }

  function excluir() {
    if (temProdutos) {
      setErro(ERRO_CATEGORIA_COM_PRODUTOS);
    } else if (window.confirm(`Excluir a categoria “${nome}”?`)) {
      executar(() => excluirCategoria(id));
    }
  }

  return (
    <section className="cartao">
      <h2 className="text-lg font-bold wrap-anywhere">{nome}</h2>
      <div className="-ml-4 flex flex-wrap">
        <button
          type="button"
          className="botao-leve disabled:opacity-40"
          aria-label={`Subir ${nome}`}
          disabled={salvando || primeira}
          onClick={() => executar(() => moverCategoria(id, "subir"))}
        >
          ↑
        </button>
        <button
          type="button"
          className="botao-leve disabled:opacity-40"
          aria-label={`Descer ${nome}`}
          disabled={salvando || ultima}
          onClick={() => executar(() => moverCategoria(id, "descer"))}
        >
          ↓
        </button>
        <button
          type="button"
          className="botao-leve"
          aria-label={`Renomear ${nome}`}
          disabled={salvando}
          onClick={aoRenomear}
        >
          Renomear
        </button>
        <button
          type="button"
          className="botao-leve"
          aria-label={`Excluir ${nome}`}
          disabled={salvando}
          onClick={excluir}
        >
          Excluir
        </button>
      </div>
      {erro && (
        <p role="alert" className="mb-2 text-sm text-red-700">
          {erro}
        </p>
      )}
      {temProdutos ? (
        <ul>{children}</ul>
      ) : (
        <p className="border-t border-stone-200 pt-3 text-stone-600">
          Nenhum produto nesta categoria.
        </p>
      )}
    </section>
  );
}
