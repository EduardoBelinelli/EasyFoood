import { agruparEscolhas, type Escolha } from "@/lib/opcoes";

/** "Adicionais: Bacon, Queijo extra", uma linha por grupo. */
export function EscolhasItem({ escolhas }: { escolhas: Escolha[] }) {
  return agruparEscolhas(escolhas).map(({ grupo, nomes }) => (
    <span key={grupo} className="block text-sm text-stone-700 wrap-anywhere">
      {grupo}: {nomes}
    </span>
  ));
}
