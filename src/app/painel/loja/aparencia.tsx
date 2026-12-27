"use client";

import Image from "next/image";
import { useOptimistic, useState } from "react";
import { useConfirmacao } from "@/componentes/confirmacao";
import type { Loja } from "@/lib/acesso";
import {
  CORES,
  LADO_MAXIMO_BANNER,
  type Cor,
  type ImagemLoja,
} from "@/lib/aparencia";
import { enderecoFoto, ERRO_FORMATO_FOTO, TIPOS_FOTO } from "@/lib/foto";
import { reduzirFoto } from "@/lib/reduzir-foto";
import { useAcao } from "../cardapio/usar-acao";
import { mudarCor, salvarImagem } from "./acoes";

export function Aparencia({ loja }: { loja: Loja }) {
  return (
    <section className="cartao mt-6 flex flex-col gap-6">
      <h2 className="text-lg font-bold">Aparência do cardápio</h2>
      <EscolherImagem
        qual="banner"
        titulo="Banner"
        ajuda="Use uma imagem deitada, de 1500 por 500. O que passar disso é cortado nas bordas."
        caminho={loja.banner_caminho}
        ladoMaximo={LADO_MAXIMO_BANNER}
        formato="aspect-3/1 w-full max-w-lg"
      />
      <EscolherImagem
        qual="logo"
        titulo="Logo"
        ajuda="Use uma imagem quadrada. Fundo transparente fica branco."
        caminho={loja.logo_caminho}
        formato="size-32"
      />
      <EscolherCor atual={loja.cor} />
      <a
        href={`/loja/${loja.slug}`}
        target="_blank"
        rel="noopener"
        className="flex min-h-11 items-center self-start font-semibold text-destaque hover:underline"
      >
        Ver meu cardápio
      </a>
    </section>
  );
}

type PropsImagem = {
  qual: ImagemLoja;
  titulo: string;
  ajuda: string;
  caminho: string | null;
  ladoMaximo?: number;
  /** As classes que dão o tamanho e a proporção da prévia. */
  formato: string;
};

function EscolherImagem({
  qual,
  titulo,
  ajuda,
  caminho,
  ladoMaximo,
  formato,
}: PropsImagem) {
  const { erro, salvando, executar } = useAcao();
  const [enviando, setEnviando] = useState(false); // falso também ao remover
  const { perguntar, confirmacao } = useConfirmacao();

  function escolher(arquivo: File | undefined) {
    if (!arquivo) return;
    setEnviando(true);
    executar(async () => {
      let reduzida: File;
      try {
        if (!TIPOS_FOTO.includes(arquivo.type)) throw new Error("Outro formato.");
        reduzida = await reduzirFoto(arquivo, ladoMaximo);
      } catch {
        return { ok: false, erro: ERRO_FORMATO_FOTO };
      }
      return salvarImagem(qual, reduzida);
    });
  }

  const remover = () =>
    perguntar({
      titulo: `Remover o ${qual}?`,
      acao: "Remover",
      aoConfirmar: () => {
        setEnviando(false);
        executar(() => salvarImagem(qual, null));
      },
    });

  return (
    <div role="group" aria-label={titulo} className="flex flex-col gap-2">
      <h3 className="font-medium">{titulo}</h3>
      {caminho ? (
        // unoptimized: a imagem já foi reduzida antes do envio.
        <Image
          unoptimized
          src={enderecoFoto(caminho)}
          alt={`${titulo} atual`}
          width={1500}
          height={qual === "banner" ? 500 : 1500}
          className={`${formato} rounded-lg border border-stone-200 bg-stone-200 object-cover`}
        />
      ) : (
        <div aria-hidden className={`${formato} rounded-lg bg-stone-200`} />
      )}
      <p id={`${qual}-ajuda`} className="text-sm text-stone-600">
        {ajuda}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="botao-leve relative cursor-pointer border border-stone-400 has-disabled:cursor-not-allowed has-disabled:opacity-60 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-destaque">
          {salvando && enviando
            ? "Enviando..."
            : `${caminho ? "Trocar" : "Escolher"} ${qual}`}
          <input
            type="file"
            accept={TIPOS_FOTO.join(",")}
            disabled={salvando}
            aria-describedby={`${qual}-ajuda ${qual}-erro`}
            className="sr-only"
            onChange={(e) => {
              const arquivo = e.target.files?.[0];
              e.target.value = ""; // deixa escolher o mesmo arquivo de novo
              escolher(arquivo);
            }}
          />
        </label>
        {caminho && (
          <button
            type="button"
            className="botao-leve disabled:cursor-not-allowed disabled:opacity-60"
            aria-label={`Remover ${qual}`}
            disabled={salvando}
            onClick={remover}
          >
            Remover
          </button>
        )}
      </div>
      <p id={`${qual}-erro`} role="alert" className="text-sm text-red-700">
        {erro}
      </p>
      {confirmacao}
    </div>
  );
}

function EscolherCor({ atual }: { atual: Cor }) {
  // Se a gravação falhar, o valor volta sozinho para o que está no banco.
  const [marcada, mostrar] = useOptimistic(atual);
  const { erro, salvando, executar } = useAcao();

  function escolher(cor: Cor) {
    // Sem "disabled": o botão travado perderia o foco de quem usa o teclado.
    if (salvando || cor === marcada) return;
    executar(() => {
      mostrar(cor);
      return mudarCor(cor);
    });
  }

  return (
    <div role="group" aria-label="Cor da loja" className="flex flex-col gap-2">
      <h3 className="font-medium">Cor da loja</h3>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(CORES) as Cor[]).map((cor) => (
          <button
            key={cor}
            type="button"
            aria-pressed={cor === marcada}
            aria-disabled={salvando}
            onClick={() => escolher(cor)}
            className={`flex min-h-11 items-center gap-2 rounded-lg border-2 px-3 font-medium ${
              cor === marcada
                ? "border-stone-900 bg-stone-100"
                : "border-stone-200 hover:border-stone-400"
            }`}
          >
            <span
              aria-hidden
              style={{ backgroundColor: CORES[cor] }}
              className="flex size-6 items-center justify-center rounded-full text-sm text-white"
            >
              {cor === marcada && "✓"}
            </span>
            <span className="first-letter:uppercase inline-block">{cor}</span>
          </button>
        ))}
      </div>
      {erro && (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      )}
    </div>
  );
}
