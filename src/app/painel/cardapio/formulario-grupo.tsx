"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type SubmitEvent } from "react";
import { Janela } from "@/componentes/janela";
import {
  MAXIMO_OPCOES,
  validarGrupo,
  type DigitadoGrupo,
  type DigitadoOpcao,
  type ErrosGrupo,
  type Grupo,
} from "@/lib/cardapio";
import { centavosParaTexto, textoParaCentavos } from "@/lib/dinheiro";
import { ERRO_SALVAR } from "../loja/mensagens";
import { salvarGrupo } from "./acoes";
import { BotoesFormulario, Campo } from "./campo";
import { Interruptor } from "./interruptor";

/** A chave identifica a linha na tela, mesmo mudando de lugar. */
type LinhaOpcao = DigitadoOpcao & { chave: number };
type Campos = Omit<DigitadoGrupo, "opcoes"> & { opcoes: LinhaOpcao[] };

type Props = { grupo: Grupo | null; aoFechar: () => void };

export function FormularioGrupo({ grupo, aoFechar }: Props) {
  const [campos, setCampos] = useState<Campos>({
    nome: grupo?.nome ?? "",
    obrigatorio: grupo ? grupo.minimo > 0 : false,
    maximo: String(grupo?.maximo ?? 1),
    opcoes: grupo?.opcoes.map(({ id, nome, preco_centavos, descricao }, chave) => ({
      chave,
      id,
      nome,
      preco: preco_centavos > 0 ? centavosParaTexto(preco_centavos) : "",
      descricao,
    })) ?? [{ chave: 0, id: null, nome: "", preco: "", descricao: "" }],
  });
  const [erros, setErros] = useState<ErrosGrupo>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvando, iniciar] = useTransition();
  const { opcoes } = campos;

  function mudar(parte: Partial<Campos>) {
    setCampos((antes) => ({ ...antes, ...parte }));
  }

  /** Os erros são por posição: ao mexer na lista, deixam de valer. */
  function mudarLista(novas: LinhaOpcao[]) {
    mudar({ opcoes: novas });
    setErros((antes) => ({ ...antes, lista: undefined, opcoes: undefined }));
  }

  function mudarOpcao(posicao: number, parte: Partial<DigitadoOpcao>) {
    mudar({
      opcoes: opcoes.map((opcao, i) =>
        i === posicao ? { ...opcao, ...parte } : opcao,
      ),
    });
  }

  function adicionar() {
    const chave = Math.max(-1, ...opcoes.map((opcao) => opcao.chave)) + 1;
    mudarLista([
      ...opcoes,
      { chave, id: null, nome: "", preco: "", descricao: "" },
    ]);
  }

  function trocar(de: number, para: number) {
    const novas = [...opcoes];
    [novas[de], novas[para]] = [novas[para], novas[de]];
    mudarLista(novas);
  }

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroGeral("");
    const validacao = validarGrupo(campos);
    setErros(validacao.ok ? {} : validacao.erros);
    if (!validacao.ok) return;

    iniciar(async () => {
      try {
        const resposta = await salvarGrupo(grupo?.id ?? null, campos);
        if (resposta.ok) {
          aoFechar();
        } else {
          // A janela continua aberta, com tudo o que foi digitado.
          setErros(resposta.erros);
          setErroGeral(resposta.geral ?? "");
        }
      } catch (falha) {
        unstable_rethrow(falha);
        setErroGeral(ERRO_SALVAR);
      }
    });
  }

  return (
    <Janela
      titulo={grupo ? "Editar grupo" : "Novo grupo"}
      travada={salvando}
      aoFechar={aoFechar}
    >
      <form noValidate onSubmit={enviar} className="flex flex-col gap-4">
        <fieldset disabled={salvando} className="flex min-w-0 flex-col gap-3">
          <Campo rotulo="Nome do grupo" erro={erros.nome}>
            {(props) => (
              <input
                {...props}
                autoFocus
                autoComplete="off"
                value={campos.nome}
                onChange={(e) => mudar({ nome: e.target.value })}
              />
            )}
          </Campo>
          <Interruptor
            ligado={campos.obrigatorio}
            texto="O cliente é obrigado a escolher"
            aoTocar={() => mudar({ obrigatorio: !campos.obrigatorio })}
          />
          <Campo rotulo="Quantas opções ele pode escolher" erro={erros.maximo}>
            {(props) => (
              <input
                {...props}
                inputMode="numeric"
                autoComplete="off"
                value={campos.maximo}
                onChange={(e) => mudar({ maximo: e.target.value })}
              />
            )}
          </Campo>

          <div>
            <h3 className="font-bold">Opções</h3>
            <p className="text-sm text-stone-600">
              Salve o grupo para colocar as fotos.
            </p>
          </div>
          <ul className="flex flex-col gap-3">
            {opcoes.map((opcao, posicao) => (
              <li
                key={opcao.chave}
                className="rounded-lg border border-stone-200 p-3"
              >
                <div className="grid gap-x-3 sm:grid-cols-[2fr_1fr]">
                  <Campo rotulo="Título" erro={erros.opcoes?.[posicao]?.nome}>
                    {(props) => (
                      <input
                        {...props}
                        // Só na linha que acabou de ser adicionada.
                        autoFocus={opcao.chave > 0 && !opcao.id}
                        autoComplete="off"
                        value={opcao.nome}
                        onChange={(e) =>
                          mudarOpcao(posicao, { nome: e.target.value })
                        }
                      />
                    )}
                  </Campo>
                  <Campo
                    rotulo="Preço a mais"
                    erro={erros.opcoes?.[posicao]?.preco}
                  >
                    {(props) => (
                      <input
                        {...props}
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="Grátis"
                        value={opcao.preco}
                        onChange={(e) =>
                          mudarOpcao(posicao, { preco: e.target.value })
                        }
                        onBlur={(e) => {
                          const centavos = textoParaCentavos(e.target.value);
                          if (centavos) {
                            mudarOpcao(posicao, {
                              preco: centavosParaTexto(centavos),
                            });
                          }
                        }}
                      />
                    )}
                  </Campo>
                </div>
                <Campo
                  rotulo="Descrição (opcional)"
                  erro={erros.opcoes?.[posicao]?.descricao}
                >
                  {(props) => (
                    <textarea
                      {...props}
                      rows={2}
                      value={opcao.descricao}
                      onChange={(e) =>
                        mudarOpcao(posicao, { descricao: e.target.value })
                      }
                    />
                  )}
                </Campo>
                <div className="-ml-3 flex flex-wrap">
                  <button
                    type="button"
                    className="botao-leve disabled:opacity-40"
                    aria-label={`Subir opção ${posicao + 1}`}
                    disabled={posicao === 0}
                    onClick={() => trocar(posicao, posicao - 1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="botao-leve disabled:opacity-40"
                    aria-label={`Descer opção ${posicao + 1}`}
                    disabled={posicao === opcoes.length - 1}
                    onClick={() => trocar(posicao, posicao + 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="botao-leve disabled:opacity-40"
                    aria-label={`Remover opção ${posicao + 1}`}
                    disabled={opcoes.length === 1}
                    onClick={() =>
                      mudarLista(opcoes.filter((_, i) => i !== posicao))
                    }
                  >
                    Remover
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {erros.lista && (
            <p role="alert" className="text-sm text-red-700">
              {erros.lista}
            </p>
          )}
          <button
            type="button"
            className="botao-leve self-start border border-stone-400 disabled:opacity-40"
            disabled={opcoes.length >= MAXIMO_OPCOES}
            onClick={adicionar}
          >
            Adicionar opção
          </button>
        </fieldset>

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
