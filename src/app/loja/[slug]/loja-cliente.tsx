"use client";

import { useMemo, useRef, useState } from "react";
import { FotoProduto } from "@/componentes/foto-produto";
import { resumoEntrega } from "@/lib/bairros";
import { adicionarItem, MAXIMO_LINHAS, substituirItem } from "@/lib/carrinho";
import type { CardapioCliente, ProdutoCliente } from "@/lib/dados-cliente";
import { centavosParaTexto } from "@/lib/dinheiro";
import { menorPreco } from "@/lib/opcoes";
import { novaChaveEnvio, type DigitadoPedido } from "@/lib/pedido";
import { Carrinho } from "./carrinho";
import { DetalhesProduto } from "./detalhes-produto";
import { Finalizar } from "./finalizar";
import { useCarrinho } from "./usar-carrinho";

const FECHADA = "Estamos fechados agora.";

function precoNaLista({ preco_centavos, grupos }: ProdutoCliente): string {
  const menor = menorPreco(preco_centavos, grupos);
  const texto = centavosParaTexto(menor);
  return menor > preco_centavos ? `A partir de ${texto}` : texto;
}

export function LojaCliente({ cardapio }: { cardapio: CardapioCliente }) {
  const { aberta, categorias } = cardapio;
  const produtos = useMemo(
    () => categorias.flatMap((categoria) => categoria.produtos),
    [categorias],
  );
  const carrinho = useCarrinho(cardapio.slug, produtos);
  const [janela, setJanela] = useState<
    | { produto: ProdutoCliente; editando?: number } // a posição no carrinho
    | "carrinho"
    | "finalizar"
    | null
  >(null);
  // Ficam aqui, e não no formulário, para sobreviver a uma ida ao carrinho.
  const [digitado, setDigitado] = useState<DigitadoPedido>({
    nome: "",
    telefone: "",
    email: "",
    tipo: "retirada",
    bairroId: "",
    rua: "",
    numero: "",
    complemento: "",
    referencia: "",
    observacao: "",
  });
  const envio = useRef({ conteudo: "", chave: "" });

  function chaveDoEnvio(conteudo: string) {
    if (envio.current.conteudo !== conteudo) {
      envio.current = { conteudo, chave: novaChaveEnvio() };
    }
    return envio.current.chave;
  }

  const fechar = () => setJanela(null);
  const temBarra = aberta && carrinho.quantidade > 0;

  return (
    <div className={`mx-auto w-full max-w-2xl ${temBarra ? "pb-28" : "pb-8"}`}>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4">
        <h1 className="min-w-0 text-2xl font-bold wrap-anywhere">
          {cardapio.nome}
        </h1>
        <p
          className={`rounded-full px-3 py-1 text-sm font-semibold text-white ${
            aberta ? "bg-green-700" : "bg-stone-600"
          }`}
        >
          {aberta ? "Aberta" : "Fechada"}
        </p>
        {cardapio.aceitaEntrega && (
          <div className="w-full text-stone-600">
            <p>{resumoEntrega(cardapio.bairros)}</p>
            {cardapio.pedidoMinimoCentavos > 0 && (
              <p>
                Pedido mínimo para entrega:{" "}
                {centavosParaTexto(cardapio.pedidoMinimoCentavos)}
              </p>
            )}
          </div>
        )}
      </header>
      {!aberta && (
        <p role="status" className="cartao mx-4 mb-4 font-medium">
          {FECHADA}
        </p>
      )}

      {categorias.length === 0 ? (
        <main className="p-4">
          <p className="cartao text-stone-600">
            O cardápio ainda está sendo montado.
          </p>
        </main>
      ) : (
        <>
          <nav
            aria-label="Categorias"
            className="sticky top-0 z-10 flex gap-2 overflow-x-auto border-b border-stone-200 bg-stone-50 px-4 py-2"
          >
            {categorias.map(({ id, nome }) => (
              <a
                key={id}
                href={`#categoria-${id}`}
                className="flex min-h-11 max-w-60 shrink-0 items-center rounded-lg px-3 font-medium text-destaque hover:bg-destaque-claro"
              >
                <span className="truncate">{nome}</span>
              </a>
            ))}
          </nav>
          <main className="p-4">
            {categorias.map(({ id, nome, produtos }) => (
              <section
                key={id}
                id={`categoria-${id}`}
                className="mb-6 scroll-mt-20"
              >
                <h2 className="text-lg font-bold wrap-anywhere">{nome}</h2>
                <ul>
                  {produtos.map((produto) => (
                    <li key={produto.id} className="border-b border-stone-200">
                      <button
                        type="button"
                        disabled={!produto.disponivel}
                        onClick={() => setJanela({ produto })}
                        className="flex w-full gap-3 py-3 text-left disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <FotoProduto src={produto.foto} lado={88} />
                        <span className="min-w-0 flex-1 wrap-anywhere">
                          <span className="block font-medium">{produto.nome}</span>
                          {produto.descricao && (
                            <span className="line-clamp-2 text-sm text-stone-600">
                              {produto.descricao}
                            </span>
                          )}
                          <span className="block font-semibold">
                            {precoNaLista(produto)}
                          </span>
                          {!produto.disponivel && (
                            <span className="block font-semibold">Esgotado</span>
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </main>
        </>
      )}

      {temBarra && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-stone-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            className="botao mx-auto flex w-full max-w-2xl"
            onClick={() => setJanela("carrinho")}
          >
            Ver carrinho • {carrinho.quantidade}{" "}
            {carrinho.quantidade === 1 ? "item" : "itens"} •{" "}
            {centavosParaTexto(carrinho.subtotal)}
          </button>
        </div>
      )}

      {janela === "carrinho" && (
        <Carrinho
          carrinho={carrinho}
          aoEditar={(editando) =>
            setJanela({ produto: carrinho.linhas[editando].produto, editando })
          }
          aoContinuar={() => setJanela("finalizar")}
          aoFechar={fechar}
        />
      )}
      {janela === "finalizar" && (
        <Finalizar
          cardapio={cardapio}
          carrinho={carrinho}
          digitado={digitado}
          aoMudar={(parte) => setDigitado((antes) => ({ ...antes, ...parte }))}
          chaveDoEnvio={chaveDoEnvio}
          aoVoltar={() => setJanela("carrinho")}
        />
      )}
      {typeof janela === "object" && janela && (
        <DetalhesProduto
          produto={janela.produto}
          item={
            janela.editando === undefined
              ? undefined
              : carrinho.itens[janela.editando]
          }
          impedimento={
            !aberta
              ? FECHADA
              : janela.editando === undefined &&
                  carrinho.linhas.length >= MAXIMO_LINHAS
                ? "Seu carrinho está cheio."
                : null
          }
          aoSalvar={(item) => {
            if (janela.editando === undefined) {
              carrinho.mudar(adicionarItem(carrinho.itens, item));
              fechar();
            } else {
              carrinho.mudar(
                substituirItem(carrinho.itens, janela.editando, item),
              );
              setJanela("carrinho");
            }
          }}
          aoFechar={
            janela.editando === undefined ? fechar : () => setJanela("carrinho")
          }
        />
      )}
    </div>
  );
}
