"use client";

import { useOptimistic } from "react";
import { useConfirmacao } from "@/componentes/confirmacao";
import { FotoProduto } from "@/componentes/foto-produto";
import type { Produto } from "@/lib/cardapio";
import { centavosParaTexto } from "@/lib/dinheiro";
import { enderecoFoto } from "@/lib/foto";
import { excluirProduto, mudarDisponivel } from "./acoes";
import { Interruptor } from "./interruptor";
import { useAcao } from "./usar-acao";

type Props = {
  produto: Produto;
  /** Nomes dos grupos que ele usa. */
  grupos: string[];
  aoEditar: () => void;
};

export function LinhaProduto({ produto, grupos, aoEditar }: Props) {
  // Se a gravação falhar, o valor volta sozinho para o que está no banco.
  const [disponivel, mostrar] = useOptimistic(produto.disponivel);
  const { erro, salvando, executar } = useAcao();
  const { perguntar, confirmacao } = useConfirmacao();
  const texto = disponivel ? "Disponível" : "Esgotado";

  function alternar() {
    const novo = !produto.disponivel;
    executar(() => {
      mostrar(novo);
      return mudarDisponivel(produto.id, novo);
    });
  }

  const excluir = () =>
    perguntar({
      titulo: `Excluir “${produto.nome}”?`,
      texto: "Os pedidos antigos continuam guardados.",
      acao: "Excluir",
      aoConfirmar: () => executar(() => excluirProduto(produto.id)),
    });

  return (
    <li className="flex gap-3 border-t border-stone-200 py-3">
      <FotoProduto
        src={produto.foto_caminho && enderecoFoto(produto.foto_caminho)}
        lado={64}
      />
      <div className="min-w-0 flex-1">
        <p className="font-medium wrap-anywhere">{produto.nome}</p>
        <p className="text-stone-600">{centavosParaTexto(produto.preco_centavos)}</p>
        {grupos.length > 0 && (
          <p className="text-sm text-stone-600 wrap-anywhere">{grupos.join(", ")}</p>
        )}
        <div className="flex flex-wrap items-center gap-x-2">
          <Interruptor
            ligado={disponivel}
            texto={texto}
            rotulo={`${produto.nome}: ${texto}`}
            desativado={salvando}
            aoTocar={alternar}
            className="mr-auto"
          />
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
      {confirmacao}
    </li>
  );
}
