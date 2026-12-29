"use client";

import { useLayoutEffect } from "react";
import { vigiarLoja } from "@/lib/loja-do-master";

/** Só para o master. Antes de pintar: uma tela guardada de outra loja nem aparece. */
export function GuardaLoja({ lojaId }: { lojaId: string }) {
  useLayoutEffect(() => vigiarLoja(lojaId), [lojaId]);
  return null;
}
