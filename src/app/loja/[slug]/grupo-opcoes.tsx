import { centavosParaTexto } from "@/lib/dinheiro";
import { quantasEscolhidas, type GrupoCliente } from "@/lib/opcoes";

type Props = {
  grupo: GrupoCliente;
  escolhidas: string[];
  /** O cliente tentou adicionar sem escolher aqui. */
  faltando: boolean;
  aoTocar: (id: string) => void;
};

export function GrupoOpcoes({ grupo, escolhidas, faltando, aoTocar }: Props) {
  const { id: idGrupo, nome, minimo, maximo, opcoes } = grupo;
  const cheio = maximo > 1 && quantasEscolhidas(grupo, escolhidas) >= maximo;
  const idErro = `erro-${idGrupo}`;

  return (
    <fieldset
      aria-describedby={faltando ? idErro : undefined}
      className="min-w-0 scroll-mt-4 rounded-lg border border-stone-200 p-3"
    >
      <legend className="sr-only">{nome}</legend>
      <p aria-hidden className="font-semibold wrap-anywhere">
        {nome}
      </p>
      <p className="text-sm text-stone-600">
        {minimo > 0 && (
          <span className="font-semibold text-stone-900">Obrigatório • </span>
        )}
        {maximo === 1 ? "Escolha 1" : `Escolha até ${maximo}`}
      </p>
      {faltando && (
        <p id={idErro} role="alert" className="font-medium text-red-700 wrap-anywhere">
          Escolha uma opção em “{nome}”.
        </p>
      )}
      {opcoes.map((opcao) => {
        const marcada = escolhidas.includes(opcao.id);
        const travada = !marcada && (cheio || !opcao.disponivel);
        return (
          <label
            key={opcao.id}
            className={`flex min-h-11 items-center gap-3 py-1 ${
              travada ? "cursor-not-allowed opacity-60" : "cursor-pointer"
            }`}
          >
            <input
              // Obrigatório de uma só não desmarca, como todo "radio".
              type={minimo > 0 && maximo === 1 ? "radio" : "checkbox"}
              name={idGrupo}
              className="size-5 shrink-0 accent-destaque"
              checked={marcada}
              disabled={travada}
              onChange={() => aoTocar(opcao.id)}
            />
            <span className="min-w-0 flex-1 wrap-anywhere">{opcao.nome}</span>
            <span className="shrink-0 text-right">
              {opcao.preco_centavos > 0 &&
                `+ ${centavosParaTexto(opcao.preco_centavos)}`}
              {!opcao.disponivel && (
                <span className="block font-semibold">Esgotado</span>
              )}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
