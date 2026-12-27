import {
  Children,
  isValidElement,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Campo } from "@/app/painel/cardapio/campo";
import { CupomDoPedido, type CupomNoPedido } from "@/app/loja/[slug]/cupom-do-pedido";
import { Finalizar } from "@/app/loja/[slug]/finalizar";
import { ERRO_CUPOM } from "@/lib/pedido";

// Sem navegador nos testes: a tela é chamada como função, com um estado de mentira.
const { memoria, enviarPedido, conferirCupom } = vi.hoisted(() => ({
  enviarPedido: vi.fn(),
  conferirCupom: vi.fn(),
  memoria: {
    ...{ vagas: [] as unknown[], vez: 0, fazendo: undefined as unknown },
    efeitos: [] as { fazer: () => unknown; depende: unknown[] }[],
  },
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState(inicial: unknown) {
    const { vagas } = memoria;
    const vez = memoria.vez++;
    if (!(vez in vagas)) vagas[vez] = inicial;
    return [vagas[vez], (novo: unknown) => void (vagas[vez] = novo)];
  },
  useRef: (inicial: unknown) => ({ current: inicial }),
  useEffect: (fazer: () => unknown, depende: unknown[]) =>
    void memoria.efeitos.push({ fazer, depende }),
  useEffectEvent: (fazer: unknown) => fazer,
  useId: () => "id",
  useTransition: () => [false, (fazer: () => unknown) => void (memoria.fazendo = fazer())],
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  unstable_rethrow: () => {},
}));
vi.mock("@/app/loja/[slug]/acoes", () => ({ enviarPedido, conferirCupom }));
vi.mock("@/lib/pedidos-navegador", () => ({ guardarPedido: () => {} }));

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
function todos(no: ReactNode): Elemento[] {
  return Children.toArray(no).flatMap((filho) => {
    if (!isValidElement<Elemento["props"]>(filho)) return [];
    if (filho.type === Campo) return [filho, ...todos(Campo(filho.props as never))];
    return [filho, ...todos(filho.props.children)];
  });
}
const texto = (no: ReactNode): string =>
  Children.toArray(no)
    .map((filho) =>
      isValidElement<Elemento["props"]>(filho)
        ? texto(
            typeof filho.type === "function"
              ? (filho.type as (props: unknown) => ReactNode)(filho.props)
              : filho.props.children,
          )
        : String(filho),
    )
    .join("");

beforeEach(() => {
  Object.assign(memoria, { vagas: [], vez: 0, efeitos: [], fazendo: undefined });
  enviarPedido.mockReset();
  conferirCupom.mockReset();
});

describe("o campo do cupom", () => {
  const aoMudar = vi.fn();
  beforeEach(() => void aoMudar.mockReset());
  const props = { slug: "x-tudo", subtotal: 1999, telefone: "119", travado: false, aoMudar };
  const desenhar = (mudanca: Partial<ComponentProps<typeof CupomDoPedido>> = {}) => {
    Object.assign(memoria, { vez: 0, efeitos: [] });
    const tela = CupomDoPedido({ ...props, ...mudanca });
    const tudo = todos(tela);
    return {
      tela: texto(tela),
      botao: (nome: string) =>
        tudo.find((e) => e.type === "button" && texto(e) === nome)!.props
          .onClick as () => void,
      input: tudo.find((e) => e.type === "input")?.props as
        | { onChange(e: object): void; onKeyDown(e: object): void; value: string }
        | undefined,
      erro: () => tudo.find((e) => e.type === Campo)?.props.erro,
    };
  };
  const digitar = (value: string) => {
    desenhar().botao("Adicionar cupom")();
    desenhar().input!.onChange({ target: { value } });
  };

  it("Enter aplica em maiúsculas e não envia o pedido", () => {
    digitar(" natal10 ");
    const preventDefault = vi.fn();
    desenhar().input!.onKeyDown({ key: "a", preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
    desenhar().input!.onKeyDown({ key: "Enter", preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(aoMudar).toHaveBeenCalledExactlyOnceWith({ codigo: "NATAL10", desconto: 0 });
  });

  it("vazio avisa, sem perguntar ao servidor", () => {
    digitar(" ");
    desenhar().botao("Aplicar")();
    expect(desenhar().erro()).toBe("Cupom inválido.");
    expect(aoMudar).not.toHaveBeenCalled();
  });

  it("aplicado, mostra o código e Remover", () => {
    const { tela, botao } = desenhar({
      cupom: { codigo: "NATAL10", desconto: 199, subtotal: 1999 },
    });
    expect(tela).toBe("Cupom NATAL10 aplicadoRemover");
    expect(memoria.efeitos[0].fazer()).toBeUndefined();
    expect(conferirCupom).not.toHaveBeenCalled();
    botao("Remover")();
    expect(aoMudar).toHaveBeenCalledExactlyOnceWith(undefined);
  });

  /** O carrinho mudou depois da conferência: 1999 virou 3998. */
  const mudouCarrinho = { subtotal: 3998, cupom: { codigo: "NATAL10", desconto: 199, subtotal: 1999 } };

  it("se o carrinho mudou, pergunta de novo e troca o desconto", async () => {
    conferirCupom.mockResolvedValue({ ok: true, codigo: "NATAL10", desconto: 399 });
    expect(desenhar(mudouCarrinho).tela).toBe("Conferindo o cupom...");
    memoria.efeitos[0].fazer();
    expect(conferirCupom).toHaveBeenCalledExactlyOnceWith("x-tudo", "NATAL10", 3998, "119");
    await vi.waitFor(() =>
      expect(aoMudar).toHaveBeenCalledExactlyOnceWith({
        ...{ codigo: "NATAL10", desconto: 399, subtotal: 3998 },
      }),
    );
  });

  it.each([
    ["recusado", () => Promise.resolve({ ok: false, erro: "Este cupom venceu." }), "Este cupom venceu."],
    ["sem internet", () => Promise.reject(new Error("rede")), ERRO_CUPOM],
  ])("%s: o cupom sai, com o motivo e o código no campo", async (_nome, resposta, erro) => {
    conferirCupom.mockImplementation(resposta);
    desenhar(mudouCarrinho);
    memoria.efeitos[0].fazer();
    await vi.waitFor(() => expect(aoMudar).toHaveBeenCalledExactlyOnceWith(undefined));
    const depois = desenhar({ subtotal: 3998 });
    expect(depois.erro()).toBe(erro);
    expect(depois.input!.value).toBe("NATAL10");
  });

  it("resposta de um carrinho que já mudou é ignorada", async () => {
    conferirCupom.mockResolvedValue({ ok: true, codigo: "NATAL10", desconto: 399 });
    desenhar(mudouCarrinho);
    (memoria.efeitos[0].fazer() as () => void)();
    await new Promise((pronto) => setTimeout(pronto));
    expect(aoMudar).not.toHaveBeenCalled();
  });
});

describe("finalizar com cupom", () => {
  const BAIRRO = "90000000-0000-4000-8000-000000000013";
  const aoMudar = vi.fn();
  const chaves: string[] = [];
  beforeEach(() => {
    aoMudar.mockReset();
    chaves.length = 0;
  });
  const abrir = (cupom?: CupomNoPedido, { subtotal = 1999, tipo = "entrega" } = {}) => {
    memoria.vez = 0;
    const tela = Finalizar({
      cardapio: {
        ...{ slug: "x-tudo", aberta: true, aceitaEntrega: true, pedidoMinimoCentavos: 1999 },
        bairros: [{ id: BAIRRO, nome: "Centro", taxaCentavos: 500 }],
      },
      carrinho: { itens: [{}], subtotal, mudar: () => {} },
      digitado: {
        ...{ nome: "Ana", telefone: "11912345678", tipo, bairroId: BAIRRO, rua: "Rua A" },
        ...{ numero: "1", referencia: "", observacao: "", cupom },
      },
      ...{ aoMudar, aoVoltar: () => {} },
      chaveDoEnvio: (conteudo: string) => chaves.push(conteudo) && "chave",
    } as unknown as ComponentProps<typeof Finalizar>);
    const tudo = todos(tela);
    const valores = tudo.find(({ type }) => type === "dl")!;
    return {
      valores: texto(valores).replace(/\u00a0/g, " "),
      travado: tudo.find((e) => e.props.type === "submit")!.props.disabled,
      async enviar() {
        const { onSubmit } = tudo.find(({ type }) => type === "form")!.props;
        (onSubmit as (e: object) => void)({ preventDefault() {} });
        await memoria.fazendo;
        const [, , pedido, , total, , codigo] = enviarPedido.mock.lastCall!;
        return { pedido, total, codigo };
      },
    };
  };
  const NATAL = { codigo: "NATAL10", desconto: 199, subtotal: 1999 };

  it.each([
    ["entrega", "SubtotalR$ 19,99Desconto-R$ 1,99Taxa de entregaR$ 5,00TotalR$ 23,00", 2300],
    ["retirada", "SubtotalR$ 19,99Desconto-R$ 1,99TotalR$ 18,00", 1800],
  ])("na %s, o total é subtotal menos desconto mais taxa", async (tipo, esperado, total) => {
    enviarPedido.mockResolvedValue({ ok: true, codigo: "x", naConta: true });
    const tela = abrir(NATAL, { tipo });
    expect(tela.valores).toBe(esperado);
    // O mínimo da loja, de 19,99, olha o subtotal antes do desconto.
    expect(tela.travado).toBe(false);
    const enviado = await tela.enviar();
    expect(enviado).toMatchObject({ total, codigo: "NATAL10" });
    expect(enviado.pedido).not.toHaveProperty("cupom");
  });

  it("carrinho mudou: não envia antes de conferir de novo", () => {
    const tela = abrir(NATAL, { subtotal: 3998 });
    expect(tela.valores).toContain("DescontoConferindo...");
    expect(tela.travado).toBe(true);
  });

  it("sem cupom, os valores são os de antes", () => {
    expect(abrir().valores).toBe("SubtotalR$ 19,99Taxa de entregaR$ 5,00TotalR$ 24,99");
  });

  it("o cupom entra no conteúdo que define a chave do envio", async () => {
    enviarPedido.mockResolvedValue({ ok: false });
    await abrir(NATAL).enviar();
    await abrir(NATAL).enviar();
    await abrir().enviar();
    expect(chaves[0]).toBe(chaves[1]);
    expect(chaves[2]).not.toBe(chaves[0]);
  });

  it.each([
    ["sai", { cupom: undefined }],
    ["confere", { cupom: { codigo: "NATAL10", desconto: 0 } }],
  ])("recusa que diz %s: só o cupom muda no que foi digitado", async (cupom, mudanca) => {
    enviarPedido.mockResolvedValue({ ok: false, geral: "motivo", cupom });
    await abrir(NATAL).enviar();
    expect(aoMudar).toHaveBeenCalledExactlyOnceWith(mudanca);
    expect(memoria.vagas).toContain("motivo");
  });

  it("sem resposta do servidor, o cupom fica: a chave precisa ser a mesma", async () => {
    enviarPedido.mockRejectedValue(new Error("rede"));
    await abrir(NATAL).enviar();
    expect(aoMudar).not.toHaveBeenCalled();
  });
});
