"use client";

import { useState } from "react";
import { useConfirmacao } from "@/componentes/confirmacao";
import type { Entregador } from "@/lib/entregadores";
import { mostrarTelefone } from "@/lib/telefone";
import { useAcao } from "../cardapio/usar-acao";
import { excluirEntregador } from "./acoes";
import { FormularioEntregador } from "./formulario-entregador";

export function Entregadores({ entregadores }: { entregadores: Entregador[] }) {
  const [editando, setEditando] = useState<Entregador | null>(null);

  return (
    <section className="cartao mt-6 flex flex-col gap-4">
      <h2 className="text-lg font-bold">Entregadores</h2>
      <FormularioEntregador entregador={null} />
      {entregadores.length === 0 ? (
        <p className="text-stone-600">Nenhum entregador cadastrado.</p>
      ) : (
        <ul>
          {entregadores.map((entregador) => (
            <LinhaEntregador
              key={entregador.id}
              entregador={entregador}
              aoEditar={() => setEditando(entregador)}
            />
          ))}
        </ul>
      )}
      {editando && (
        <FormularioEntregador
          entregador={editando}
          aoFechar={() => setEditando(null)}
        />
      )}
    </section>
  );
}

type PropsLinha = { entregador: Entregador; aoEditar: () => void };

function LinhaEntregador({ entregador, aoEditar }: PropsLinha) {
  const { id, nome, whatsapp } = entregador;
  const { erro, salvando, executar } = useAcao();
  const { perguntar, confirmacao } = useConfirmacao();

  const excluir = () =>
    perguntar({
      titulo: `Excluir “${nome}”?`,
      acao: "Excluir",
      aoConfirmar: () => executar(() => excluirEntregador(id)),
    });

  return (
    <li className="border-t border-stone-200 py-2">
      <div className="flex flex-wrap items-center gap-x-2">
        <p className="mr-auto min-w-0 wrap-anywhere">
          <span className="font-medium">{nome}</span>{" "}
          <span className="whitespace-nowrap text-stone-600">
            {mostrarTelefone(whatsapp)}
          </span>
        </p>
        <div className="-ml-4 flex sm:ml-0">
          <button
            type="button"
            className="botao-leve"
            aria-label={`Editar ${nome}`}
            disabled={salvando}
            onClick={aoEditar}
          >
            Editar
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
      </div>
      {erro && (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      )}
      {confirmacao}
    </li>
  );
}
