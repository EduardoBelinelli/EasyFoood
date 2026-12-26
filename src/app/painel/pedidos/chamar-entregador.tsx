"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { Janela } from "@/componentes/janela";
import type { PedidoPainel } from "@/lib/pedidos-painel";
import { mostrarTelefone } from "@/lib/telefone";
import { linkWhatsApp, mensagemDaEntrega } from "@/lib/whatsapp";
import { buscarParaChamar, type ParaChamar } from "./acoes";
import { ERRO_ENTREGADORES } from "./mensagens";

/** O botão do cartão e a janela com a lista. Não muda a etapa do pedido. */
export function ChamarEntregador({ pedido }: { pedido: PedidoPainel }) {
  const [dados, setDados] = useState<ParaChamar | null>(null);
  const [erro, setErro] = useState("");
  const [abrindo, iniciar] = useTransition();

  // Busca a cada abertura: esta tela fica aberta o dia todo, e o endereço do cliente
  // não pode ir para um número que a loja já trocou ou excluiu.
  function abrir() {
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await buscarParaChamar();
        if (resposta.ok) setDados(resposta.dados);
        else setErro(resposta.erro);
      } catch (falha) {
        unstable_rethrow(falha);
        setErro(ERRO_ENTREGADORES);
      }
    });
  }

  const fechar = () => setDados(null);

  return (
    <>
      <button
        type="button"
        className="botao-leve w-full border border-stone-400"
        aria-label={`Chamar entregador: pedido ${pedido.numero}`}
        disabled={abrindo}
        onClick={abrir}
      >
        Chamar entregador
      </button>
      {erro && (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      )}
      {dados && (
        <Janela titulo="Chamar entregador" travada={false} aoFechar={fechar}>
          <div className="flex flex-col gap-4">
            {dados.entregadores.length === 0 ? (
              <>
                <p>Nenhum entregador cadastrado.</p>
                {dados.podeCadastrar && (
                  <Link href="/painel/loja" className="botao">
                    Cadastrar entregador
                  </Link>
                )}
              </>
            ) : (
              <ul className="flex flex-col gap-2">
                {dados.entregadores.map(({ id, nome, whatsapp }) => (
                  <li key={id}>
                    <a
                      href={linkWhatsApp(
                        whatsapp,
                        mensagemDaEntrega(pedido, dados.loja),
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-12 flex-wrap items-center gap-x-3 rounded-lg border border-stone-300 px-4 py-2 hover:bg-stone-50"
                    >
                      <span className="min-w-0 font-medium wrap-anywhere">{nome}</span>
                      <span className="text-stone-600">{mostrarTelefone(whatsapp)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="botao-leve" onClick={fechar}>
              Fechar
            </button>
          </div>
        </Janela>
      )}
    </>
  );
}
