"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useState, useTransition, type SubmitEvent } from "react";
import { Janela } from "@/componentes/janela";
import {
  validarProduto,
  type Categoria,
  type DigitadoProduto,
  type ErrosProduto,
  type Grupo,
  type Produto,
} from "@/lib/cardapio";
import { centavosParaTexto, textoParaCentavos } from "@/lib/dinheiro";
import { enderecoFoto, ERRO_FORMATO_FOTO, TIPOS_FOTO } from "@/lib/foto";
import { regraDoGrupo } from "@/lib/opcoes";
import { reduzirFoto } from "@/lib/reduzir-foto";
import { ERRO_SALVAR } from "../loja/mensagens";
import { salvarProduto } from "./acoes";
import { BotoesFormulario, Campo } from "./campo";
import { FotoProduto } from "@/componentes/foto-produto";

type Props = {
  produto: Produto | null;
  categorias: Categoria[];
  grupos: Grupo[];
  aoFechar: () => void;
};

export function usaGrupo(produto: Produto, grupo: Grupo): boolean {
  return grupo.produto_grupos.some(({ produto_id }) => produto_id === produto.id);
}

export function FormularioProduto({
  produto,
  categorias,
  grupos,
  aoFechar,
}: Props) {
  const [campos, setCampos] = useState<DigitadoProduto>({
    nome: produto?.nome ?? "",
    descricao: produto?.descricao ?? "",
    preco: produto ? centavosParaTexto(produto.preco_centavos) : "",
    categoriaId: produto?.categoria_id ?? "",
  });
  const [marcados, setMarcados] = useState(() =>
    grupos
      .filter((grupo) => produto && usaGrupo(produto, grupo))
      .map(({ id }) => id),
  );
  const [foto, setFoto] = useState<{ arquivo: File; previa: string } | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [erros, setErros] = useState<ErrosProduto>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvando, iniciar] = useTransition();
  const idFoto = useId();

  // Com uma categoria só, ela já vem escolhida.
  const digitado =
    !campos.categoriaId && categorias.length === 1
      ? { ...campos, categoriaId: categorias[0].id }
      : campos;
  const fotoAtual = produto?.foto_caminho
    ? enderecoFoto(produto.foto_caminho)
    : null;

  // Libera a memória da prévia ao trocar a foto ou fechar.
  const previa = foto?.previa;
  useEffect(() => {
    if (previa) return () => URL.revokeObjectURL(previa);
  }, [previa]);

  function mudar(parte: Partial<DigitadoProduto>) {
    setCampos((antes) => ({ ...antes, ...parte }));
  }

  async function escolherFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    setErros((antes) => ({ ...antes, foto: undefined }));
    setPreparando(true);
    try {
      if (!TIPOS_FOTO.includes(arquivo.type)) throw new Error("Outro formato.");
      const reduzida = await reduzirFoto(arquivo);
      setFoto({ arquivo: reduzida, previa: URL.createObjectURL(reduzida) });
    } catch {
      setErros((antes) => ({ ...antes, foto: ERRO_FORMATO_FOTO }));
    } finally {
      setPreparando(false);
    }
  }

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroGeral("");
    const validacao = validarProduto(digitado);
    setErros(validacao.ok ? {} : validacao.erros);
    if (!validacao.ok) return;

    iniciar(async () => {
      try {
        const resposta = await salvarProduto(
          produto?.id ?? null,
          digitado,
          foto?.arquivo ?? null,
          // Deixa de fora um grupo excluído com a janela aberta.
          grupos.map(({ id }) => id).filter((id) => marcados.includes(id)),
        );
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
      titulo={produto ? "Editar produto" : "Adicionar produto"}
      travada={salvando}
      aoFechar={aoFechar}
    >
      <form noValidate onSubmit={enviar} className="flex flex-col gap-4">
        {/* Trava os campos durante o envio, para nada digitado ficar de fora. */}
        <fieldset disabled={salvando} className="flex min-w-0 flex-col gap-3">
          <Campo rotulo="Nome" erro={erros.nome}>
            {(props) => (
              <input
                {...props}
                autoFocus
                autoComplete="off"
                value={digitado.nome}
                onChange={(e) => mudar({ nome: e.target.value })}
              />
            )}
          </Campo>
          <Campo rotulo="Descrição (opcional)" erro={erros.descricao}>
            {(props) => (
              <textarea
                {...props}
                rows={3}
                value={digitado.descricao}
                onChange={(e) => mudar({ descricao: e.target.value })}
              />
            )}
          </Campo>
          <Campo rotulo="Preço" erro={erros.preco}>
            {(props) => (
              <input
                {...props}
                inputMode="decimal"
                autoComplete="off"
                placeholder="R$ 0,00"
                value={digitado.preco}
                onChange={(e) => mudar({ preco: e.target.value })}
                onBlur={(e) => {
                  const centavos = textoParaCentavos(e.target.value);
                  if (centavos) mudar({ preco: centavosParaTexto(centavos) });
                }}
              />
            )}
          </Campo>
          <Campo rotulo="Categoria" erro={erros.categoriaId}>
            {(props) => (
              <select
                {...props}
                value={digitado.categoriaId}
                onChange={(e) => mudar({ categoriaId: e.target.value })}
              >
                <option value="" disabled>
                  Escolha
                </option>
                {categorias.map(({ id, nome }) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
            )}
          </Campo>

          <div className="flex flex-col gap-1">
            <p className="font-medium">Foto (opcional)</p>
            <div className="flex items-center gap-3">
              <FotoProduto src={previa ?? fotoAtual} lado={96} />
              <div className="flex min-w-0 flex-col items-start gap-1">
                <label className="botao-leve relative cursor-pointer border border-stone-400 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-destaque">
                  {preparando
                    ? "Preparando..."
                    : previa || fotoAtual
                      ? "Trocar foto"
                      : "Escolher foto"}
                  <input
                    type="file"
                    accept={TIPOS_FOTO.join(",")}
                    disabled={preparando}
                    aria-describedby={`${idFoto}-erro`}
                    className="sr-only"
                    onChange={(e) => {
                      const arquivo = e.target.files?.[0];
                      e.target.value = ""; // deixa escolher o mesmo arquivo de novo
                      void escolherFoto(arquivo);
                    }}
                  />
                </label>
                {foto && (
                  <button
                    type="button"
                    className="botao-leve"
                    onClick={() => {
                      setFoto(null);
                      setErros((antes) => ({ ...antes, foto: undefined }));
                    }}
                  >
                    Desfazer
                  </button>
                )}
              </div>
            </div>
            <p id={`${idFoto}-erro`} role="alert" className="text-sm text-red-700">
              {erros.foto}
            </p>
          </div>

          <fieldset className="min-w-0">
            <legend className="font-medium">Adicionais e opções</legend>
            {grupos.length === 0 && (
              <p className="text-stone-600">Você ainda não criou grupos.</p>
            )}
            {grupos.map((grupo) => (
              <label
                key={grupo.id}
                className="flex min-h-11 cursor-pointer items-center gap-3 py-1"
              >
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-destaque"
                  checked={marcados.includes(grupo.id)}
                  onChange={(e) =>
                    setMarcados(
                      e.target.checked
                        ? [...marcados, grupo.id]
                        : marcados.filter((id) => id !== grupo.id),
                    )
                  }
                />
                <span className="min-w-0 wrap-anywhere">
                  {grupo.nome}
                  <span className="block text-sm text-stone-600">
                    {regraDoGrupo(grupo)}
                  </span>
                </span>
              </label>
            ))}
            {erros.grupos && (
              <p role="alert" className="text-sm text-red-700">
                {erros.grupos}
              </p>
            )}
          </fieldset>
        </fieldset>

        {erroGeral && (
          <p role="alert" className="text-red-700">
            {erroGeral}
          </p>
        )}
        <BotoesFormulario
          salvando={salvando}
          impedido={preparando}
          aoCancelar={aoFechar}
        />
      </form>
    </Janela>
  );
}
