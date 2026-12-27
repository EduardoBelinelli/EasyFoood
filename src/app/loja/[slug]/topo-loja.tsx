"use client";

import Image from "next/image";
import { useState } from "react";
import { Janela } from "@/componentes/janela";
import { resumoEntrega, textoTaxa } from "@/lib/bairros";
import type { CardapioCliente } from "@/lib/dados-cliente";
import { centavosParaTexto } from "@/lib/dinheiro";

const LOGO =
  "relative -mt-9 size-28 shrink-0 rounded-2xl border-4 border-white shadow-sm md:-mt-14 md:size-44";

/** Banner, logo e dados da loja. */
export function TopoLoja({ cardapio }: { cardapio: CardapioCliente }) {
  const { nome, banner, logo, aberta, endereco, telefone, bairros } = cardapio;
  const [mostrarInfo, setMostrarInfo] = useState(false);
  const temInfo = Boolean(endereco || telefone || cardapio.aceitaEntrega);

  return (
    <header>
      {banner ? (
        <div className="relative">
          <div aria-hidden className="absolute inset-x-0 top-0 bottom-1/3 bg-destaque" />
          <div className="relative mx-auto max-w-7xl px-4 pt-4">
            {/* unoptimized: a imagem já foi reduzida antes do envio. */}
            <Image
              unoptimized
              src={banner}
              alt=""
              width={1500}
              height={500}
              loading="eager"
              fetchPriority="high"
              className="aspect-3/1 w-full rounded-2xl border-4 border-white bg-stone-200 object-cover"
            />
          </div>
        </div>
      ) : (
        <div aria-hidden className="h-20 bg-destaque md:h-32" />
      )}

      <div className="mx-auto max-w-7xl px-4 pb-4">
        {/* A logo sobe um terço sobre o banner; o nome e o endereço, nunca. */}
        <div className={`flex gap-3 md:gap-5 ${banner ? "md:ml-8" : ""}`}>
          {logo ? (
            <Image
              unoptimized
              src={logo}
              alt=""
              width={256}
              height={256}
              loading="eager"
              className={`${LOGO} bg-white object-cover`}
            />
          ) : (
            <div
              aria-hidden
              className={`${LOGO} flex items-center justify-center bg-destaque text-5xl font-bold text-white md:text-7xl`}
            >
              {[...nome][0]?.toLocaleUpperCase("pt-BR")}
            </div>
          )}
          <div className="min-w-0 flex-1 pt-2 wrap-anywhere">
            <h1 className="text-2xl font-bold max-[22rem]:text-xl md:text-3xl">
              {nome}
            </h1>
            {endereco && <p className="text-stone-600">{endereco}</p>}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <p
            className={`rounded-full px-3 py-1 text-sm font-semibold text-white ${
              aberta ? "bg-green-700" : "bg-red-700"
            }`}
          >
            {aberta ? "Aberta" : "Fechada"}
          </p>
          {temInfo && (
            <button
              type="button"
              className="min-h-11 font-semibold text-destaque hover:underline"
              onClick={() => setMostrarInfo(true)}
            >
              Mais informações
            </button>
          )}
        </div>
        {cardapio.aceitaEntrega && (
          <div className="text-stone-600">
            <p>{resumoEntrega(bairros)}</p>
            {cardapio.pedidoMinimoCentavos > 0 && (
              <p>
                Pedido mínimo para entrega:{" "}
                {centavosParaTexto(cardapio.pedidoMinimoCentavos)}
              </p>
            )}
          </div>
        )}
      </div>

      {mostrarInfo && (
        <Janela
          titulo="Mais informações"
          travada={false}
          aoFechar={() => setMostrarInfo(false)}
        >
          <div className="flex flex-col gap-4">
            {endereco && (
              <section>
                <h3 className="font-semibold">Endereço</h3>
                <p className="wrap-anywhere">{endereco}</p>
              </section>
            )}
            {telefone && (
              <section>
                <h3 className="font-semibold">Telefone</h3>
                <a
                  href={`tel:${telefone.replace(/[^\d+]/g, "")}`}
                  className="inline-flex min-h-11 items-center font-medium text-destaque underline"
                >
                  {telefone}
                </a>
              </section>
            )}
            {cardapio.aceitaEntrega && (
              <section>
                <h3 className="font-semibold">Bairros atendidos</h3>
                <ul>
                  {bairros.map((bairro) => (
                    <li
                      key={bairro.id}
                      className="flex justify-between gap-3 border-b border-stone-200 py-2"
                    >
                      <span className="min-w-0 wrap-anywhere">{bairro.nome}</span>
                      <span className="shrink-0">
                        {textoTaxa(bairro.taxaCentavos)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {cardapio.aceitaEntrega && cardapio.pedidoMinimoCentavos > 0 && (
              <section>
                <h3 className="font-semibold">Pedido mínimo para entrega</h3>
                <p>{centavosParaTexto(cardapio.pedidoMinimoCentavos)}</p>
              </section>
            )}
            <button
              type="button"
              className="botao-leve"
              onClick={() => setMostrarInfo(false)}
            >
              Fechar
            </button>
          </div>
        </Janela>
      )}
    </header>
  );
}
