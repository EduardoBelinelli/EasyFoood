"use client";

import { unstable_rethrow } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import type { Produto } from "@/lib/cardapio";
import { centavosParaTexto } from "@/lib/dinheiro";
import { enderecoFoto } from "@/lib/foto";
import { ERRO_SALVAR } from "../loja/mensagens";
import { excluirProduto, mudarDisponivel, type Resultado } from "./acoes";
import { FotoProduto } from "@/componentes/foto-produto";

type Props = { produto: Produto; aoEditar: () => void };

export function LinhaProduto({ produto, aoEditar }: Props) {
  // Se a gravação falhar, o valor volta sozinho para o que está no banco.
  const [disponivel, mostrar] = useOptimistic(produto.disponivel);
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

  function alternar() {
    const novo = !produto.disponivel;
    executar(() => {
      mostrar(novo);
      return mudarDisponivel(produto.id, novo);
    });
  }

  function excluir() {
    const pergunta = `Excluir “${produto.nome}”? Os pedidos antigos continuam guardados.`;
    if (window.confirm(pergunta)) executar(() => excluirProduto(produto.id));
  }

  return (
    <li className="flex gap-3 border-t border-stone-200 py-3">
      <FotoProduto
        src={produto.foto_caminho && enderecoFoto(produto.foto_caminho)}
        lado={64}
      />
      <div className="min-w-0 flex-1">
        <p className="font-medium wrap-anywhere">{produto.nome}</p>
        <p className="text-stone-600">{centavosParaTexto(produto.preco_centavos)}</p>
        <div className="flex flex-wrap items-center gap-x-2">
          <button
            type="button"
            role="switch"
            aria-checked={disponivel}
            aria-label={`${produto.nome}: ${disponivel ? "Disponível" : "Esgotado"}`}
            disabled={salvando}
            onClick={alternar}
            className="mr-auto flex min-h-11 items-center gap-2 font-medium"
          >
            <span
              aria-hidden
              className={`flex h-7 w-12 items-center rounded-full p-1 ${
                disponivel ? "justify-end bg-green-700" : "justify-start bg-stone-500"
              }`}
            >
              <span className="size-5 rounded-full bg-white" />
            </span>
            {disponivel ? "Disponível" : "Esgotado"}
          </button>
          <div className="-ml-4 flex sm:ml-0">
            <button
              type="button"
              className="botao-leve"
              aria-label={`Editar ${produto.nome}`}
              disabled={salvando}
              onClick={aoEditar}
            >
              Editar
            </button>
            <button
              type="button"
              className="botao-leve"
              aria-label={`Excluir ${produto.nome}`}
              disabled={salvando}
              onClick={excluir}
            >
              Excluir
            </button>
          </div>
        </div>
        {erro && (
          <p role="alert" className="text-sm text-red-700">
            {erro}
          </p>
        )}
      </div>
    </li>
  );
}
