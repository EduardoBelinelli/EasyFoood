import { FotoProduto } from "@/componentes/foto-produto";
import { centavosParaTexto } from "@/lib/dinheiro";
import {
  quantasEscolhidas,
  textoEscolha,
  type GrupoCliente,
  type OpcaoCliente,
} from "@/lib/opcoes";

type Props = {
  grupo: GrupoCliente<OpcaoCliente>;
  escolhidas: string[];
  /** O cliente tentou adicionar sem escolher aqui. */
  faltando: boolean;
  aoTocar: (id: string) => void;
};

export function GrupoOpcoes({ grupo, escolhidas, faltando, aoTocar }: Props) {
  const { id: idGrupo, nome, minimo, maximo, opcoes } = grupo;
  const cheio = maximo > 1 && quantasEscolhidas(grupo, escolhidas) >= maximo;
  // Se só algumas têm foto, as outras ganham um espaço, para alinhar os títulos.
  const temFoto = opcoes.some(({ foto }) => foto);
  const idRegra = `regra-${idGrupo}`;
  const idErro = `erro-${idGrupo}`;

  return (
    <fieldset
      aria-describedby={faltando ? `${idRegra} ${idErro}` : idRegra}
      className="min-w-0 scroll-mt-2 overflow-hidden rounded-lg border border-stone-200"
    >
      <legend className="sr-only">{nome}</legend>
      <div className="flex items-center justify-between gap-3 bg-stone-100 px-4 py-2">
        <div className="min-w-0">
          <p aria-hidden className="font-semibold wrap-anywhere">
            {nome}
          </p>
          <p id={idRegra} className="text-sm text-stone-600">
            {textoEscolha(maximo)}
          </p>
        </div>
        {minimo > 0 && (
          <span className="shrink-0 rounded-full bg-stone-700 px-2 py-1 text-xs font-semibold text-white">
            Obrigatório
          </span>
        )}
      </div>
      {faltando && (
        <p
          id={idErro}
          role="alert"
          className="px-4 py-2 font-medium text-red-700 wrap-anywhere"
        >
          Escolha uma opção em “{nome}”.
        </p>
      )}
      {opcoes.map((opcao) => {
        const marcada = escolhidas.includes(opcao.id);
        const travada = !marcada && (cheio || !opcao.disponivel);
        return (
          <label
            key={opcao.id}
            className={`flex min-h-12 items-center gap-3 border-t border-stone-200 px-4 py-2 has-checked:bg-destaque-claro ${
              travada ? "cursor-not-allowed opacity-60" : "cursor-pointer"
            }`}
          >
            {temFoto && <FotoProduto src={opcao.foto} lado={64} />}
            <span className="min-w-0 flex-1 wrap-anywhere">
              <span className="font-medium">{opcao.nome}</span>
              {opcao.descricao && (
                <span className="block text-sm whitespace-pre-line text-stone-600">
                  {opcao.descricao}
                </span>
              )}
              {opcao.preco_centavos > 0 && (
                <span className="block text-sm text-stone-600">
                  + {centavosParaTexto(opcao.preco_centavos)}
                </span>
              )}
              {!opcao.disponivel && (
                <span className="block text-sm font-semibold">Esgotado</span>
              )}
            </span>
            <input
              // Obrigatório de uma só não desmarca, como todo "radio".
              type={minimo > 0 && maximo === 1 ? "radio" : "checkbox"}
              name={idGrupo}
              className={`marcador ${maximo === 1 ? "rounded-full" : "rounded"}`}
              checked={marcada}
              disabled={travada}
              onChange={() => aoTocar(opcao.id)}
            />
          </label>
        );
      })}
    </fieldset>
  );
}
