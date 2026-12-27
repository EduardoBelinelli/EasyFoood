"use client";

import { useOptimistic, useState } from "react";
import { useConfirmacao } from "@/componentes/confirmacao";
import { resumoDoCupom, type CupomNaLista } from "@/lib/cupons";
import { Interruptor } from "../cardapio/interruptor";
import { useAcao } from "../cardapio/usar-acao";
import { excluirCupom, mudarCupomAtivo } from "./acoes";
import { FormularioCupom } from "./formulario-cupom";

export function Cupons({ cupons }: { cupons: CupomNaLista[] }) {
  const [aberto, setAberto] = useState<CupomNaLista | "novo" | null>(null);

  return (
    <section className="cartao mt-6 flex flex-col gap-4">
      <h2 className="text-lg font-bold">Cupons</h2>
      <button
        type="button"
        className="botao self-start"
        onClick={() => setAberto("novo")}
      >
        Adicionar cupom
      </button>
      {cupons.length === 0 ? (
        <p className="text-stone-600">Nenhum cupom criado.</p>
      ) : (
        <ul>
          {cupons.map((cupom) => (
            <LinhaCupom
              key={cupom.id}
              cupom={cupom}
              aoEditar={() => setAberto(cupom)}
            />
          ))}
        </ul>
      )}
      {aberto && (
        <FormularioCupom
          cupom={aberto === "novo" ? null : aberto}
          aoFechar={() => setAberto(null)}
        />
      )}
    </section>
  );
}

type PropsLinha = { cupom: CupomNaLista; aoEditar: () => void };

function LinhaCupom({ cupom, aoEditar }: PropsLinha) {
  const { id, codigo, situacao } = cupom;
  // Se a gravação falhar, o valor volta sozinho para o que está no banco.
  const [ativo, mostrar] = useOptimistic(cupom.ativo);
  const { erro, salvando, executar } = useAcao();
  const { perguntar, confirmacao } = useConfirmacao();
  const texto = ativo ? "Ativo" : "Pausado";

  function alternar() {
    const novo = !cupom.ativo;
    executar(() => {
      mostrar(novo);
      return mudarCupomAtivo(id, novo);
    });
  }

  const excluir = () =>
    perguntar({
      titulo: `Excluir o cupom ${codigo}?`,
      texto: "Os pedidos antigos continuam guardados.",
      acao: "Excluir",
      aoConfirmar: () => executar(() => excluirCupom(id)),
    });

  return (
    <li className="border-t border-stone-200 py-2">
      <p className="flex flex-wrap items-center gap-x-2 wrap-anywhere">
        <span className="font-medium">{codigo}</span>
        {situacao && (
          <span className="rounded bg-amber-100 px-2 text-sm font-semibold text-amber-950">
            {situacao}
          </span>
        )}
      </p>
      <p className="text-stone-600">{resumoDoCupom(cupom)}</p>
      <div className="flex flex-wrap items-center gap-x-2">
        <Interruptor
          ligado={ativo}
          texto={texto}
          rotulo={`${codigo}: ${texto}`}
          desativado={salvando}
          aoTocar={alternar}
          className="mr-auto"
        />
        <div className="-ml-4 flex sm:ml-0">
          <button
            type="button"
            className="botao-leve"
            aria-label={`Editar ${codigo}`}
            disabled={salvando}
            onClick={aoEditar}
          >
            Editar
          </button>
          <button
            type="button"
            className="botao-leve"
            aria-label={`Excluir ${codigo}`}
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
