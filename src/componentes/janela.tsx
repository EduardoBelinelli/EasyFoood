"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type ReactNode,
} from "react";
import { prepararJanelaCheia } from "./janela-cheia";

type PropsJanela = {
  titulo: string;
  /** Enquanto salva, a tecla Esc não fecha. */
  travada: boolean;
  aoFechar: () => void;
  /**
   * Opcional: ocupa a tela toda no celular e, no computador, a largura dada por
   * estas classes. Quem usa monta o cabeçalho. Também fecha ao tocar fora.
   */
  cheia?: string;
  /** Opcional: a janela é um cupom de papel. Quem usa monta o título e a rolagem. */
  cupom?: boolean;
  children: ReactNode;
};

function tocouFora({ target, currentTarget, clientX, clientY }: MouseEvent) {
  const { left, right, top, bottom } = currentTarget.getBoundingClientRect();
  return (
    target === currentTarget &&
    (clientX < left || clientX > right || clientY < top || clientY > bottom)
  );
}

/** Janela por cima da tela. Quem usa mostra e esconde. */
export function Janela({
  titulo,
  travada,
  aoFechar,
  cheia,
  cupom = false,
  children,
}: PropsJanela) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  // Quem arrasta para selecionar um texto e solta fora não quer fechar.
  const comecouFora = useRef(false);
  const ehCheia = cheia !== undefined;
  const comTitulo = !ehCheia && !cupom;

  useLayoutEffect(() => {
    const janela = ref.current;
    const desfazer = ehCheia && janela ? prepararJanelaCheia(janela) : undefined;
    janela?.showModal();
    return () => {
      janela?.close(); // devolve o foco ao botão que abriu
      desfazer?.();
    };
  }, [ehCheia]);

  return (
    <dialog
      ref={ref}
      aria-label={comTitulo ? undefined : titulo}
      aria-labelledby={comTitulo ? idTitulo : undefined}
      onCancel={(e) => {
        if (travada) e.preventDefault();
      }}
      onClose={(e) => {
        if (!e.currentTarget.open) aoFechar();
      }}
      onPointerDown={
        ehCheia
          ? (e) => {
              comecouFora.current = tocouFora(e);
            }
          : undefined
      }
      onClick={
        ehCheia
          ? (e) => {
              if (!travada && comecouFora.current && tocouFora(e)) aoFechar();
            }
          : undefined
      }
      className={
        ehCheia
          ? `janela-cheia ${cheia}`
          : cupom
            ? "cupom fixed m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-[30rem] flex-col overflow-visible bg-transparent text-stone-900 backdrop:bg-black/50 open:flex"
            : "cartao m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain text-stone-900 backdrop:bg-black/50"
      }
    >
      {comTitulo && (
        <h2 id={idTitulo} className="mb-4 text-xl font-bold wrap-anywhere">
          {titulo}
        </h2>
      )}
      {children}
    </dialog>
  );
}
