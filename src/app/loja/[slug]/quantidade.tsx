import { MAXIMO_QUANTIDADE } from "@/lib/carrinho";

type Props = { nome: string; valor: number; aoMudar: (valor: number) => void };

export function Quantidade({ nome, valor, aoMudar }: Props) {
  const botao =
    "size-11 rounded-lg border border-stone-400 text-xl font-semibold disabled:opacity-40";
  return (
    <div role="group" aria-label={`Quantidade de ${nome}`} className="flex items-center">
      <button
        type="button"
        aria-label="Diminuir"
        className={botao}
        disabled={valor <= 1}
        onClick={() => aoMudar(valor - 1)}
      >
        −
      </button>
      <span aria-live="polite" className="w-10 text-center font-semibold">
        {valor}
      </span>
      <button
        type="button"
        aria-label="Aumentar"
        className={botao}
        disabled={valor >= MAXIMO_QUANTIDADE}
        onClick={() => aoMudar(valor + 1)}
      >
        +
      </button>
    </div>
  );
}
