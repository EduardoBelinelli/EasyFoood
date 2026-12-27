"use client";

import { useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";
import { guardar, ler, ouvir } from "@/lib/guardado";
import { ERRO_CUPOM, traduzirRecusa } from "@/lib/pedido";
import { conferirCupom, type RespostaCupom } from "./acoes";

const chaveDoCupom = (slug: string) => `cupom:${slug}`;

// Toques seguidos na quantidade fazem uma conferência só, depois do último.
const ESPERA = 400;
// Sem resposta até aqui, o cupom sai: "Finalizar pedido" não fica preso.
const LIMITE = 10_000;
const FALHA: RespostaCupom = { ok: false, erro: ERRO_CUPOM };

/** Só o código, só nesta aba e um por loja. Null tira. */
export function guardarCupom(slug: string, codigo: string | null) {
  guardar(chaveDoCupom(slug), codigo, "aba");
}

function lerCodigo(guardado: string | null): string | null {
  try {
    const codigo: unknown = JSON.parse(guardado ?? "null");
    return typeof codigo === "string" && codigo ? codigo : null;
  } catch {
    return null;
  }
}

type Carrinho = { quantidade: number; subtotal: number };

/**
 * O cupom do carrinho. Fica na tela da loja, e não no campo, para a conferência andar
 * com o carrinho fechado e em "Finalizar pedido". O desconto vem sempre do servidor e
 * só vale para o subtotal que ele conferiu.
 */
export function useCupom(slug: string, carrinho: Carrinho, telefone: string) {
  const { subtotal } = carrinho;
  const guardado = useSyncExternalStore(
    ouvir,
    () => ler(chaveDoCupom(slug), "aba"),
    () => null,
  );
  const codigo = lerCodigo(guardado);
  const [conferido, setConferido] = useState<{
    codigo: string;
    subtotal: number;
    desconto: number;
    /** O que falta para o cupom valer. Enquanto isso, ele fica sem desconto. */
    espera?: string;
  } | null>(null);
  const [recusa, setRecusa] = useState<{ codigo: string; erro: string } | null>(null);

  const ultimo = conferido?.codigo === codigo ? conferido : null;
  const atual = ultimo?.subtotal === subtotal ? ultimo : null;
  const conferindo = codigo !== null && carrinho.quantidade > 0 && !atual;

  const perguntar = useEffectEvent((codigo: string) =>
    conferirCupom(slug, codigo, subtotal, telefone),
  );
  const responder = useEffectEvent((codigo: string, resposta: RespostaCupom) => {
    if (resposta.ok) {
      setConferido({ codigo, subtotal, desconto: resposta.desconto });
    } else if (resposta.espera) {
      setConferido({ codigo, subtotal, desconto: 0, espera: resposta.erro });
    } else {
      mudar(null, { codigo, erro: resposta.erro });
    }
  });

  useEffect(() => {
    if (!conferindo || codigo === null) return;
    let vale = true; // falso se o carrinho mudou antes de a resposta chegar
    let limite: ReturnType<typeof setTimeout>;
    const chegou = (resposta: RespostaCupom) => {
      if (vale) responder(codigo, resposta);
      vale = false;
    };
    const espera = setTimeout(() => {
      limite = setTimeout(() => chegou(FALHA), LIMITE);
      perguntar(codigo)
        .catch(() => FALHA)
        .then(chegou);
    }, ESPERA);
    return () => {
      vale = false;
      clearTimeout(espera);
      clearTimeout(limite);
    };
  }, [conferindo, codigo, subtotal]);

  function mudar(novo: string | null, motivo: typeof recusa = null) {
    guardarCupom(slug, novo);
    setConferido(null);
    setRecusa(motivo);
  }

  return {
    codigo,
    conferindo,
    /** Com desconto agora ou, durante a conferência, até a mudança do carrinho. */
    comDesconto: ultimo !== null && !ultimo.espera,
    aplicado: atual !== null && !atual.espera,
    desconto: atual?.desconto ?? 0,
    espera: ultimo?.espera,
    /** O último cupom que saiu sozinho, e o motivo. */
    recusa,
    aplicar(digitado: string) {
      const novo = digitado.trim().toUpperCase();
      const erro = traduzirRecusa({ erro: "cupom_invalido" });
      mudar(novo || null, novo ? null : { codigo: "", erro });
    },
    tirar: () => mudar(null),
    conferirDeNovo: () => setConferido(null),
    esquecerRecusa: () => setRecusa(null),
  };
}
