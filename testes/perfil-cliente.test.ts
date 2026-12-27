import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EnderecosFavoritos } from "@/app/loja/[slug]/perfil/enderecos-favoritos";
import { FormularioConta } from "@/app/loja/[slug]/perfil/formulario-conta";
import { JanelaNome } from "@/app/loja/[slug]/perfil/janela-nome";
import { Perfil } from "@/app/loja/[slug]/perfil/perfil";
import { Campo } from "@/app/painel/cardapio/campo";
import { Confirmacao } from "@/componentes/confirmacao";

// Sem navegador nos testes: a tela é chamada como função, com um estado de mentira.
const { memoria, salvarNome, removerEndereco } = vi.hoisted(() => ({
  memoria: { vagas: [] as unknown[], vez: 0, fazendo: Promise.resolve() as unknown },
  salvarNome: vi.fn(),
  removerEndereco: vi.fn(),
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState(inicial: unknown) {
    const { vagas } = memoria;
    const vez = memoria.vez++;
    if (!(vez in vagas)) vagas[vez] = inicial;
    return [vagas[vez], (novo: unknown) => void (vagas[vez] = novo)];
  },
  useTransition: () => [false, (fazer: () => unknown) => void (memoria.fazendo = fazer())],
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("@/app/loja/[slug]/acoes-conta", () => ({ salvarNome, removerEndereco }));

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
function todos(no: ReactNode): Elemento[] {
  return Children.toArray(no).flatMap((filho) =>
    isValidElement<Elemento["props"]>(filho)
      ? [filho, ...todos(filho.props.children)]
      : [],
  );
}
/** Mostra a tela de novo, com o estado de agora, e acha os elementos. */
function abrir(tela: () => ReactNode) {
  memoria.vagas = [];
  const achar = (serve: (e: Elemento) => boolean) => {
    memoria.vez = 0;
    return todos(tela()).find(serve);
  };
  return {
    achar: (tipo: unknown) => achar(({ type }) => type === tipo),
    botao: (texto: string) =>
      achar(({ type, props }) => type === "button" && props.children === texto)!,
  };
}
const chamar = (elemento: Elemento | undefined, funcao: string, ...valores: unknown[]) =>
  (elemento!.props[funcao] as (...valores: unknown[]) => void)(...valores);

const endereco = {
  ...{ id: "e1", bairroId: "b1", bairro: "Centro" },
  ...{ rua: "Rua A", numero: "10", referencia: "" },
};
beforeEach(() => {
  salvarNome.mockReset().mockResolvedValue({ ok: true });
  removerEndereco.mockReset().mockResolvedValue({ ok: true });
});

describe("como quer ser chamado", () => {
  /** A conta muda sozinha quando o servidor refaz a página. */
  function abrirPerfil(nome: string | null) {
    const eu = { entrou: false, nome };
    const tela = abrir(() =>
      Perfil({
        slug: "x-tudo",
        loja: { nome: "X-Tudo", cor: "laranja" },
        conta: eu.entrou
          ? { nome: eu.nome, usuario: "ana", telefone: "11912345678", enderecos: [] }
          : null,
      }),
    );
    const entrar = () => {
      eu.entrou = false;
      chamar(tela.achar(FormularioConta), "aoEntrar");
      eu.entrou = true;
    };
    return { ...tela, eu, entrar };
  }

  it("pergunta ao entrar, se a conta ainda não tem nome", () => {
    const perfil = abrirPerfil(null);
    expect(perfil.achar(JanelaNome)).toBeUndefined();
    perfil.entrar();
    expect(perfil.achar(JanelaNome)).toBeTruthy();
    perfil.eu.nome = "Ana"; // salvou
    expect(perfil.achar(JanelaNome)).toBeUndefined();
  });

  it("não pergunta se já tem nome, nem a quem só abriu o Perfil", () => {
    const comNome = abrirPerfil("Ana");
    comNome.entrar();
    expect(comNome.achar(JanelaNome)).toBeUndefined();
    const jaDentro = abrirPerfil(null);
    jaDentro.eu.entrou = true;
    expect(jaDentro.achar(JanelaNome)).toBeUndefined();
  });

  it("Agora não fecha, e a pergunta volta no próximo login", () => {
    const perfil = abrirPerfil(null);
    perfil.entrar();
    chamar(perfil.achar(JanelaNome), "aoFechar");
    expect(perfil.achar(JanelaNome)).toBeUndefined();
    perfil.entrar();
    expect(perfil.achar(JanelaNome)).toBeTruthy();
  });

  const abrirJanela = (nome: string | null, aoFechar = vi.fn()) => {
    const tela = abrir(() => JanelaNome({ slug: "x-tudo", nome, aoFechar }));
    return {
      ...tela,
      aoFechar,
      async salvar(digitado?: string) {
        if (digitado !== undefined) {
          const campo = tela.achar(Campo)!.props.children as unknown as (
            props: object,
          ) => Elemento;
          chamar(campo({}), "onChange", { target: { value: digitado } });
        }
        chamar(tela.achar("form"), "onSubmit", { preventDefault() {} });
        await memoria.fazendo;
        return tela.achar(Campo)!.props.erro;
      },
    };
  };

  it("a janela: vazio avisa sem ir ao servidor; com nome, salva e fecha", async () => {
    const janela = abrirJanela(null);
    expect(janela.botao("Salvar")).toBeTruthy();
    expect(await janela.salvar()).toBe("Escreva seu nome.");
    expect(await janela.salvar("a".repeat(81))).toBe("Use no máximo 80 letras.");
    expect(salvarNome).not.toHaveBeenCalled();
    expect(janela.aoFechar).not.toHaveBeenCalled();
    expect(await janela.salvar("Ana")).toBe("");
    expect(salvarNome).toHaveBeenCalledExactlyOnceWith("x-tudo", "Ana");
    expect(janela.aoFechar).toHaveBeenCalledOnce();
  });

  it("se não salvar, a janela fica aberta com o aviso", async () => {
    salvarNome.mockResolvedValue({ ok: false, erro: "Não consegui salvar." });
    const janela = abrirJanela("Ana");
    expect(await janela.salvar()).toBe("Não consegui salvar.");
    expect(janela.aoFechar).not.toHaveBeenCalled();
    chamar(janela.botao("Agora não"), "onClick");
    expect(janela.aoFechar).toHaveBeenCalledOnce();
  });
});

describe("endereços em Perfil", () => {
  it("Remover pede confirmação antes de remover", async () => {
    const tela = abrir(() =>
      EnderecosFavoritos({ slug: "x-tudo", enderecos: [endereco] }),
    );
    chamar(tela.botao("Remover"), "onClick");
    expect(removerEndereco).not.toHaveBeenCalled();
    const pergunta = tela.achar(Confirmacao)!;
    expect(pergunta.props.titulo).toBe("Remover este endereço?");
    chamar(pergunta, "aoConfirmar");
    await memoria.fazendo;
    expect(removerEndereco).toHaveBeenCalledExactlyOnceWith("x-tudo", "e1");
  });
});
