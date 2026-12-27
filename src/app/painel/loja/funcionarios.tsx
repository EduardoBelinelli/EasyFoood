"use client";

import { useState } from "react";
import { useConfirmacao } from "@/componentes/confirmacao";
import type { BuscaFuncionario } from "@/lib/dados-funcionarios";
import type { Funcionario } from "@/lib/funcionarios";
import { mostrarTelefone } from "@/lib/telefone";
import { useAcao } from "../cardapio/usar-acao";
import { excluirFuncionario } from "./acoes-funcionario";
import { FormularioFuncionario } from "./formulario-funcionario";

export function Funcionarios({ busca }: { busca: BuscaFuncionario }) {
  const [aberta, setAberta] = useState<"cadastro" | "senha" | null>(null);

  return (
    <section className="cartao mt-6 flex flex-col gap-4">
      <h2 className="text-lg font-bold">Funcionários</h2>
      <p className="text-stone-600">
        Você pode cadastrar 1 funcionário. Ele cuida dos pedidos e do cardápio, mas não
        vê o Dashboard nem os dados da loja.
      </p>
      {!busca.ok ? (
        <p role="alert" className="text-red-700">
          Não consegui carregar os funcionários. Recarregue a página.
        </p>
      ) : busca.funcionario ? (
        <>
          <LinhaFuncionario
            funcionario={busca.funcionario}
            aoTrocarSenha={() => setAberta("senha")}
          />
          <p className="text-stone-600">Limite de 1 funcionário atingido.</p>
        </>
      ) : (
        <>
          <p className="text-stone-600">Nenhum funcionário cadastrado.</p>
          <button
            type="button"
            className="botao self-start"
            onClick={() => setAberta("cadastro")}
          >
            Adicionar funcionário
          </button>
        </>
      )}
      {aberta && (
        <FormularioFuncionario
          soSenha={aberta === "senha"}
          aoFechar={() => setAberta(null)}
        />
      )}
    </section>
  );
}

type PropsLinha = { funcionario: Funcionario; aoTrocarSenha: () => void };

function LinhaFuncionario({ funcionario, aoTrocarSenha }: PropsLinha) {
  const { nome, telefone } = funcionario;
  const { erro, salvando, executar } = useAcao();
  const { perguntar, confirmacao } = useConfirmacao();

  const excluir = () =>
    perguntar({
      titulo: `Excluir ${nome}?`,
      texto: "O acesso dele ao painel acaba na hora.",
      acao: "Excluir",
      aoConfirmar: () => executar(() => excluirFuncionario()),
    });

  return (
    <div className="border-t border-stone-200 pt-2">
      <div className="flex flex-wrap items-center gap-x-2">
        <p className="mr-auto min-w-0 wrap-anywhere">
          <span className="font-medium">{nome}</span>{" "}
          <span className="text-stone-600">
            {telefone && mostrarTelefone(telefone)}
          </span>
        </p>
        <div className="-ml-4 flex sm:ml-0">
          <button
            type="button"
            className="botao-leve"
            aria-label={`Trocar senha de ${nome}`}
            disabled={salvando}
            onClick={aoTrocarSenha}
          >
            Trocar senha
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
    </div>
  );
}
