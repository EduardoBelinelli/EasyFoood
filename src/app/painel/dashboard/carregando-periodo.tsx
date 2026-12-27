"use client";

import { useLinkStatus } from "next/link";

/** Dentro do link do período: um traço embaixo do nome enquanto os números não chegam. */
export function CarregandoPeriodo() {
  const { pending } = useLinkStatus();
  return (
    pending && (
      <span className="absolute inset-x-4 bottom-1.5 h-0.5 animate-pulse rounded-full bg-destaque">
        <span className="sr-only">, carregando</span>
      </span>
    )
  );
}
