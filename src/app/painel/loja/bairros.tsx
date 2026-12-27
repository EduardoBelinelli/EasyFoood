"use client";

import { useOptimistic, useState } from "react";
import { useConfirmacao } from "@/componentes/confirmacao";
import { textoTaxa, type Bairro } from "@/lib/bairros";
import { Interruptor } from "../cardapio/interruptor";
import { useAcao } from "../cardapio/usar-acao";
import { excluirBairro, mudarBairroAtivo } from "./acoes";
import { FormularioBairro } from "./formulario-bairro";

export function BairrosEntrega({ bairros }: { bairros: Bairro[] }) {
  const [editando, setEditando] = useState<Bairro | null>(null);

  return (
    <section className="cartao mt-6 flex flex-col gap-4">
      <h2 className="text-lg font-bold">Bairros de entrega</h2>
      <FormularioBairro bairro={null} />
      {!bairros.some(({ ativo }) => ativo) && (
        <p role="status" className="font-medium text-amber-800">
          Cadastre ou ative pelo menos um bairro. Sem isso, os clientes só podem
          retirar no local.
        </p>
      )}
      {bairros.length > 0 && (
        <ul>
          {bairros.map((bairro) => (
            <LinhaBairro
              key={bairro.id}
              bairro={bairro}
              aoEditar={() => setEditando(bairro)}
            />
          ))}
        </ul>
      )}
      {editando && (
        <FormularioBairro bairro={editando} aoFechar={() => setEditando(null)} />
      )}
    </section>
  );
}

type PropsLinha = { bairro: Bairro; aoEditar: () => void };

function LinhaBairro({ bairro, aoEditar }: PropsLinha) {
  const { id, nome } = bairro;
  // Se a gravação falhar, o valor volta sozinho para o que está no banco.
  const [ativo, mostrar] = useOptimistic(bairro.ativo);
  const { erro, salvando, executar } = useAcao();
  const { perguntar, confirmacao } = useConfirmacao();
  const texto = ativo ? "Entregando" : "Pausado";

  function alternar() {
    const novo = !bairro.ativo;
    executar(() => {
      mostrar(novo);
      return mudarBairroAtivo(id, novo);
    });
  }

  const excluir = () =>
    perguntar({
      titulo: `Excluir “${nome}”?`,
      texto: "Os pedidos antigos continuam guardados.",
      acao: "Excluir",
      aoConfirmar: () => executar(() => excluirBairro(id)),
    });

  return (
    <li className="border-t border-stone-200 py-2">
      <p className="wrap-anywhere">
        <span className="font-medium">{nome}</span>{" "}
        <span className="whitespace-nowrap text-stone-600">
          {textoTaxa(bairro.taxa_centavos)}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-x-2">
        <Interruptor
          ligado={ativo}
          texto={texto}
          rotulo={`${nome}: ${texto}`}
          desativado={salvando}
          aoTocar={alternar}
          className="mr-auto"
        />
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
