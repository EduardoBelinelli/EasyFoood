"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition, type SubmitEvent } from "react";
import { BotoesFormulario, Campo } from "@/app/painel/cardapio/campo";
import { ERRO_SALVAR } from "@/app/painel/loja/mensagens";
import { Janela } from "@/componentes/janela";
import {
  validarConta,
  validarLojaNova,
  type Conta,
  type DigitadoConta,
  type ErrosConta,
  type LoginDoDono,
} from "@/lib/contas";
import { erroDoSlug } from "@/lib/dados-loja";
import { erroDaSenha } from "@/lib/funcionarios";
import { nomeParaSlug, TAMANHO_MAXIMO_SLUG } from "@/lib/slug";
import { criarConta, criarLoja, mudarEndereco, trocarSenha } from "./acoes";

export type Aberta =
  | { tipo: "conta" }
  | { tipo: "loja"; login: LoginDoDono }
  | { tipo: "endereco"; conta: Conta }
  | { tipo: "senha"; conta: Conta };

const TITULOS = {
  conta: "Criar conta",
  loja: "Criar loja",
  endereco: "Mudar endereço",
  senha: "Trocar senha",
};

type Props = {
  aberta: Aberta;
  aoFechar: () => void;
  /** O que a página avisa. Vazio: a própria lista já mostra a mudança. */
  aoSalvar: (aviso: string) => void;
};

/** Os erros da tela, antes de chamar o servidor, que confere tudo de novo. */
function conferir(aberta: Aberta, digitado: DigitadoConta): ErrosConta | null {
  switch (aberta.tipo) {
    case "conta":
    case "loja": {
      const validar = aberta.tipo === "conta" ? validarConta : validarLojaNova;
      const validacao = validar(digitado);
      return validacao.ok ? null : validacao.erros;
    }
    case "endereco": {
      const slug = erroDoSlug(digitado.slug.trim());
      return slug ? { slug } : null;
    }
    case "senha": {
      const senha = erroDaSenha(digitado.senha);
      return senha ? { senha } : null;
    }
  }
}

function gravar(aberta: Aberta, digitado: DigitadoConta) {
  const { nome, slug, senha } = digitado;
  switch (aberta.tipo) {
    case "conta":
      return criarConta(digitado);
    case "loja":
      return criarLoja(aberta.login.id, { nome, slug });
    case "endereco":
      return mudarEndereco(aberta.conta.id, slug);
    case "senha":
      return trocarSenha(aberta.conta.id, senha);
  }
}

export function FormularioConta({ aberta, aoFechar, aoSalvar }: Props) {
  const { tipo } = aberta;
  const lojaNova = tipo === "conta" || tipo === "loja";
  const [digitado, setDigitado] = useState<DigitadoConta>({
    ...{ nome: "", usuario: "", telefone: "", senha: "" },
    slug: tipo === "endereco" ? aberta.conta.slug : "",
  });
  // Enquanto a pessoa não mexer no endereço do cardápio, ele acompanha o nome.
  const [slugManual, setSlugManual] = useState(false);
  const [mostrando, setMostrando] = useState(false);
  const [erros, setErros] = useState<ErrosConta>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvando, iniciar] = useTransition();
  const enviando = useRef(false); // muda na hora: dois toques seguidos enviam uma vez só

  function mudar(parte: Partial<DigitadoConta>) {
    setDigitado((antes) => ({ ...antes, ...parte }));
  }

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current) return;
    setErroGeral("");
    const daTela = conferir(aberta, digitado);
    setErros(daTela ?? {});
    if (daTela) return;

    enviando.current = true;
    iniciar(async () => {
      try {
        const resposta = await gravar(aberta, digitado);
        if (resposta.ok) {
          const avisos = {
            ...{ loja: "", endereco: "", senha: "Senha trocada." },
            conta: `Conta criada. ${digitado.usuario.trim()} já pode entrar no painel.`,
          };
          return aoSalvar(avisos[tipo]);
        }
        setErros(resposta.erros);
        setErroGeral(resposta.geral ?? "");
      } catch (falha) {
        unstable_rethrow(falha);
        setErroGeral(ERRO_SALVAR);
      } finally {
        enviando.current = false;
      }
    });
  }

  // method="post": se alguém enviar antes de a página terminar de carregar, a senha não
  // vai parar no endereço do navegador.
  return (
    <Janela titulo={TITULOS[tipo]} travada={salvando} aoFechar={aoFechar}>
      <form method="post" noValidate onSubmit={enviar} className="flex flex-col gap-3">
        {(tipo === "endereco" || tipo === "senha") && (
          <p className="font-medium wrap-anywhere">{aberta.conta.nome}</p>
        )}
        {lojaNova && (
          <Campo rotulo="Nome da lanchonete" erro={erros.nome}>
            {(props) => (
              <input
                {...props}
                autoFocus
                autoComplete="off"
                readOnly={salvando}
                value={digitado.nome}
                onChange={(e) => {
                  const nome = e.target.value;
                  mudar(slugManual ? { nome } : { nome, slug: nomeParaSlug(nome) });
                }}
              />
            )}
          </Campo>
        )}
        {tipo !== "senha" && (
          <Campo rotulo="Endereço do cardápio" erro={erros.slug}>
            {(props) => (
              <>
                <input
                  {...props}
                  autoFocus={!lojaNova}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={TAMANHO_MAXIMO_SLUG}
                  readOnly={salvando}
                  value={digitado.slug}
                  onChange={(e) => {
                    // Apagou tudo: volta a acompanhar o nome.
                    setSlugManual(e.target.value !== "");
                    mudar({ slug: e.target.value.toLowerCase() });
                  }}
                />
                <p className="text-sm wrap-anywhere text-stone-600">/loja/{digitado.slug}</p>
              </>
            )}
          </Campo>
        )}
        {tipo === "endereco" && (
          <p className="text-sm font-medium text-amber-800">
            O link antigo para de funcionar.
          </p>
        )}
        {tipo === "conta" && (
          <>
            <Campo rotulo="Nome de usuário" erro={erros.usuario}>
              {(props) => (
                <input
                  {...props}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  readOnly={salvando}
                  value={digitado.usuario}
                  onChange={(e) => mudar({ usuario: e.target.value })}
                />
              )}
            </Campo>
            <Campo rotulo="Telefone com DDD" erro={erros.telefone}>
              {(props) => (
                <input
                  {...props}
                  type="tel"
                  autoComplete="off"
                  placeholder="(11) 91234-5678"
                  readOnly={salvando}
                  value={digitado.telefone}
                  onChange={(e) => mudar({ telefone: e.target.value })}
                />
              )}
            </Campo>
          </>
        )}
        {(tipo === "conta" || tipo === "senha") && (
          <Campo rotulo={tipo === "conta" ? "Senha" : "Senha nova"} erro={erros.senha}>
            {(props) => (
              <div className="flex gap-2">
                <input
                  {...props}
                  autoFocus={tipo === "senha"}
                  type={mostrando ? "text" : "password"}
                  autoComplete="new-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  readOnly={salvando}
                  value={digitado.senha}
                  onChange={(e) => mudar({ senha: e.target.value })}
                />
                <button
                  type="button"
                  className="botao-leve shrink-0"
                  aria-label={`${mostrando ? "Ocultar" : "Mostrar"} senha`}
                  onClick={() => setMostrando(!mostrando)}
                >
                  {mostrando ? "Ocultar" : "Mostrar"}
                </button>
              </div>
            )}
          </Campo>
        )}
        {erroGeral && (
          <p role="alert" className="text-red-700">
            {erroGeral}
          </p>
        )}
        <BotoesFormulario salvando={salvando} aoCancelar={aoFechar} />
      </form>
    </Janela>
  );
}
