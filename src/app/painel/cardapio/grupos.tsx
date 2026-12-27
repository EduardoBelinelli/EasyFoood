"use client";

import { useOptimistic, useState } from "react";
import { useConfirmacao } from "@/componentes/confirmacao";
import { FotoProduto } from "@/componentes/foto-produto";
import type { Grupo, OpcaoPainel } from "@/lib/cardapio";
import { centavosParaTexto } from "@/lib/dinheiro";
import { enderecoFoto, ERRO_FORMATO_FOTO, TIPOS_FOTO } from "@/lib/foto";
import { regraDoGrupo } from "@/lib/opcoes";
import { reduzirFoto } from "@/lib/reduzir-foto";
import {
  excluirGrupo,
  moverGrupo,
  mudarOpcaoDisponivel,
  salvarFotoOpcao,
} from "./acoes";
import { FormularioGrupo } from "./formulario-grupo";
import { Interruptor } from "./interruptor";
import { useAcao } from "./usar-acao";

export function Grupos({ grupos }: { grupos: Grupo[] }) {
  const [aberto, setAberto] = useState<Grupo | "novo" | null>(null);

  return (
    <>
      <button type="button" className="botao mb-6" onClick={() => setAberto("novo")}>
        Novo grupo
      </button>
      {grupos.length === 0 && (
        <p className="cartao text-stone-600">
          Crie grupos como Adicionais, Ponto da carne ou Tamanho e use nos seus
          produtos.
        </p>
      )}
      <div className="flex flex-col gap-4">
        {grupos.map((grupo, posicao) => (
          <CartaoGrupo
            key={grupo.id}
            grupo={grupo}
            primeiro={posicao === 0}
            ultimo={posicao === grupos.length - 1}
            aoEditar={() => setAberto(grupo)}
          />
        ))}
      </div>
      {aberto && (
        <FormularioGrupo
          grupo={aberto === "novo" ? null : aberto}
          aoFechar={() => setAberto(null)}
        />
      )}
    </>
  );
}

type PropsCartao = {
  grupo: Grupo;
  primeiro: boolean;
  ultimo: boolean;
  aoEditar: () => void;
};

function CartaoGrupo({ grupo, primeiro, ultimo, aoEditar }: PropsCartao) {
  const { id, nome } = grupo;
  const { erro, salvando, executar } = useAcao();
  const { perguntar, confirmacao } = useConfirmacao();
  const usos = grupo.produto_grupos.length;
  const produtos = `${usos} ${usos === 1 ? "produto" : "produtos"}`;

  const excluir = () =>
    perguntar({
      titulo: `Excluir “${nome}”?`,
      texto: `Ele sai de ${produtos}. Os pedidos antigos continuam guardados.`,
      acao: "Excluir",
      aoConfirmar: () => executar(() => excluirGrupo(id)),
    });

  return (
    <section className="cartao">
      <h2 className="text-lg font-bold wrap-anywhere">{nome}</h2>
      <p className="text-stone-600">
        {regraDoGrupo(grupo)} • Usado em {produtos}
      </p>
      <div className="-ml-4 flex flex-wrap">
        <button
          type="button"
          className="botao-leve disabled:opacity-40"
          aria-label={`Subir ${nome}`}
          disabled={salvando || primeiro}
          onClick={() => executar(() => moverGrupo(id, "subir"))}
        >
          ↑
        </button>
        <button
          type="button"
          className="botao-leve disabled:opacity-40"
          aria-label={`Descer ${nome}`}
          disabled={salvando || ultimo}
          onClick={() => executar(() => moverGrupo(id, "descer"))}
        >
          ↓
        </button>
        <button
          type="button"
          className="botao-leve"
          aria-label={`Editar ${nome}`}
          disabled={salvando}
          onClick={aoEditar}
        >
          Editar
        </button>
        <button
          type="button"
          className="botao-leve"
          aria-label={`Excluir ${nome}`}
          disabled={salvando}
          onClick={excluir}
        >
          Excluir
        </button>
      </div>
      {erro && (
        <p role="alert" className="mb-2 text-sm text-red-700">
          {erro}
        </p>
      )}
      <ul>
        {grupo.opcoes.map((opcao) => (
          <LinhaOpcao key={opcao.id} opcao={opcao} />
        ))}
      </ul>
      {confirmacao}
    </section>
  );
}

function LinhaOpcao({ opcao }: { opcao: OpcaoPainel }) {
  // Se a gravação falhar, o valor volta sozinho para o que está no banco.
  const [disponivel, mostrar] = useOptimistic(opcao.disponivel);
  const { erro, salvando, executar } = useAcao();
  const { perguntar, confirmacao } = useConfirmacao();
  const [enviando, setEnviando] = useState(false); // falso fora do envio da foto
  const texto = disponivel ? "Disponível" : "Esgotado";

  function escolherFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    setEnviando(true);
    executar(async () => {
      let reduzida: File;
      try {
        if (!TIPOS_FOTO.includes(arquivo.type)) throw new Error("Outro formato.");
        reduzida = await reduzirFoto(arquivo, 600);
      } catch {
        return { ok: false, erro: ERRO_FORMATO_FOTO };
      }
      return salvarFotoOpcao(opcao.id, reduzida);
    });
  }

  const removerFoto = () =>
    perguntar({
      titulo: `Remover a foto de “${opcao.nome}”?`,
      acao: "Remover",
      aoConfirmar: () => {
        setEnviando(false);
        executar(() => salvarFotoOpcao(opcao.id, null));
      },
    });

  function alternar() {
    const novo = !opcao.disponivel;
    setEnviando(false);
    executar(() => {
      mostrar(novo);
      return mudarOpcaoDisponivel(opcao.id, novo);
    });
  }

  return (
    <li className="border-t border-stone-200 py-1">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 wrap-anywhere">
          {opcao.nome}{" "}
          <span className="whitespace-nowrap text-stone-600">
            {opcao.preco_centavos > 0
              ? `+ ${centavosParaTexto(opcao.preco_centavos)}`
              : "Grátis"}
          </span>
        </p>
        <Interruptor
          ligado={disponivel}
          texto={texto}
          rotulo={`${opcao.nome}: ${texto}`}
          desativado={salvando}
          aoTocar={alternar}
          className="shrink-0"
        />
      </div>
      {opcao.descricao && (
        <p className="text-sm whitespace-pre-line text-stone-600 wrap-anywhere">
          {opcao.descricao}
        </p>
      )}
      <div
        role="group"
        aria-label={`Foto de ${opcao.nome}`}
        className="flex items-center gap-3 py-1"
      >
        <FotoProduto
          src={opcao.foto_caminho && enderecoFoto(opcao.foto_caminho)}
          lado={64}
        />
        <div className="flex min-w-0 flex-wrap">
          <label className="botao-leve relative cursor-pointer border border-stone-400 has-disabled:cursor-not-allowed has-disabled:opacity-60 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-destaque">
            {salvando && enviando
              ? "Enviando..."
              : `${opcao.foto_caminho ? "Trocar" : "Escolher"} foto`}
            <input
              type="file"
              accept={TIPOS_FOTO.join(",")}
              disabled={salvando}
              className="sr-only"
              onChange={(e) => {
                const arquivo = e.target.files?.[0];
                e.target.value = ""; // deixa escolher o mesmo arquivo de novo
                escolherFoto(arquivo);
              }}
            />
          </label>
          {opcao.foto_caminho && (
            <button
              type="button"
              className="botao-leve disabled:cursor-not-allowed disabled:opacity-60"
              disabled={salvando}
              onClick={removerFoto}
            >
              Remover
            </button>
          )}
        </div>
      </div>
      {erro && (
        <p role="alert" className="pb-1 text-sm text-red-700">
          {erro}
        </p>
      )}
      {confirmacao}
    </li>
  );
}
