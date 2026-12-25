import { useId, type ReactNode } from "react";

type PropsControle = {
  id: string;
  className: string;
  "aria-invalid": boolean;
  "aria-describedby": string;
};

/** Rótulo, controle e mensagem de erro, já ligados entre si. */
export function Campo({
  rotulo,
  erro,
  children,
}: {
  rotulo: string;
  erro?: string;
  children: (props: PropsControle) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {rotulo}
      </label>
      {children({
        id,
        className: "campo",
        "aria-invalid": Boolean(erro),
        "aria-describedby": `${id}-erro`,
      })}
      <p id={`${id}-erro`} className="text-sm text-red-700">
        {erro}
      </p>
    </div>
  );
}

export function BotoesFormulario({
  salvando,
  impedido = false,
  aoCancelar,
}: {
  salvando: boolean;
  impedido?: boolean;
  aoCancelar: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="botao" disabled={salvando || impedido}>
        {salvando ? "Salvando..." : "Salvar"}
      </button>
      <button
        type="button"
        className="botao-leve"
        disabled={salvando}
        onClick={aoCancelar}
      >
        Cancelar
      </button>
    </div>
  );
}
