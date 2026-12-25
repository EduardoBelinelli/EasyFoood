"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

type PropsJanela = {
  titulo: string;
  /** Enquanto salva, a tecla Esc não fecha. */
  travada: boolean;
  aoFechar: () => void;
  children: ReactNode;
};

/** Janela por cima da tela. Quem usa mostra e esconde. */
export function Janela({ titulo, travada, aoFechar, children }: PropsJanela) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();

  useLayoutEffect(() => {
    const janela = ref.current;
    janela?.showModal();
    return () => janela?.close(); // devolve o foco ao botão que abriu
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={idTitulo}
      onCancel={(e) => {
        if (travada) e.preventDefault();
      }}
      onClose={(e) => {
        if (!e.currentTarget.open) aoFechar();
      }}
      className="cartao m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain text-stone-900 backdrop:bg-black/50"
    >
      <h2 id={idTitulo} className="mb-4 text-xl font-bold wrap-anywhere">
        {titulo}
      </h2>
      {children}
    </dialog>
  );
}
