import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { Confirmacao, useConfirmacao } from "@/componentes/confirmacao";

// Sem navegador nos testes: os componentes são chamados como funções, com um estado de
// mentira, e o "toque" chama o onClick do botão.
const { estado, focado } = vi.hoisted(() => ({
  estado: { valor: null as unknown },
  focado: vi.fn(),
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState: () => [estado.valor, (novo: unknown) => (estado.valor = novo)],
  useRef: (inicial: unknown) => ({ current: inicial ?? { focus: focado } }),
  useEffect: (efeito: () => void) => efeito(),
}));

type Props = Record<string, unknown> & { children?: ReactNode };
type Elemento = ReactElement<Props>;
function todos(no: ReactNode): Elemento[] {
  return Children.toArray(no).flatMap((filho) =>
    isValidElement<Props>(filho) ? [filho, ...todos(filho.props.children)] : [],
  );
}
const abrir = (janela: ReactNode) => {
  const { props } = janela as ReactElement<Parameters<typeof Confirmacao>[0]>;
  const elementos = todos(Confirmacao(props));
  const botao = (texto: string) =>
    elementos.find((e) => e.type === "button" && e.props.children === texto)!;
  return {
    elementos,
    botao,
    tocar: (texto: string) => (botao(texto).props.onClick as () => void)(),
  };
};

const pergunta = {
  titulo: "Cancelar o pedido nº 7?",
  texto: "O valor não é devolvido sozinho.",
  acao: "Cancelar pedido",
};
beforeEach(() => {
  estado.valor = null;
  focado.mockClear();
});

it("fechada, não aparece; aberta, tem título, texto e os dois botões", () => {
  expect(useConfirmacao().confirmacao).toBeNull();
  useConfirmacao().perguntar({ ...pergunta, aoConfirmar: vi.fn() });
  const { elementos, botao } = abrir(useConfirmacao().confirmacao);
  expect(elementos[0].props.titulo).toBe(pergunta.titulo);
  expect(elementos.some((e) => e.props.children === pergunta.texto)).toBe(true);
  expect(botao("Cancelar pedido").props.className).toContain("bg-red-700");
  expect(botao("Voltar")).toBeTruthy();
  expect(focado).toHaveBeenCalledTimes(1);
  expect((botao("Voltar").props.ref as { current: unknown }).current).toBeTruthy();
});

it("voltar, ou Esc, fecha sem executar nada", () => {
  const aoConfirmar = vi.fn();
  useConfirmacao().perguntar({ ...pergunta, aoConfirmar });
  abrir(useConfirmacao().confirmacao).tocar("Voltar");
  expect(useConfirmacao().confirmacao).toBeNull();

  useConfirmacao().perguntar({ ...pergunta, aoConfirmar });
  const { elementos } = abrir(useConfirmacao().confirmacao);
  (elementos[0].props.aoFechar as () => void)(); // o que a tecla Esc chama
  expect(useConfirmacao().confirmacao).toBeNull();
  expect(aoConfirmar).not.toHaveBeenCalled();
});

it("confirmar fecha e executa uma vez só, mesmo com toque duplo", () => {
  const aoConfirmar = vi.fn();
  useConfirmacao().perguntar({ ...pergunta, aoConfirmar });
  const { tocar } = abrir(useConfirmacao().confirmacao);
  tocar("Cancelar pedido");
  tocar("Cancelar pedido");
  expect(aoConfirmar).toHaveBeenCalledTimes(1);
  expect(useConfirmacao().confirmacao).toBeNull();
});

it("a ação que não apaga nada não é vermelha, e o botão de desistir muda de nome", () => {
  const extra = { acao: "Trocar", neutra: true, voltar: "Manter carrinho" };
  useConfirmacao().perguntar({ titulo: "Trocar?", ...extra, aoConfirmar: vi.fn() });
  const { botao } = abrir(useConfirmacao().confirmacao);
  expect(botao("Trocar").props.className).toBe("botao");
  expect(botao("Manter carrinho")).toBeTruthy();
});

it("não sobrou nenhuma caixa do navegador no sistema", () => {
  const src = path.join(import.meta.dirname, "../src");
  const arquivos = readdirSync(src, { recursive: true, encoding: "utf8" });
  const usos = arquivos
    .filter((arquivo) => /\.tsx?$/.test(arquivo))
    .filter((arquivo) =>
      /\b(confirm|alert|prompt)\(/.test(readFileSync(path.join(src, arquivo), "utf8")),
    );
  expect(usos).toEqual([]);
});
