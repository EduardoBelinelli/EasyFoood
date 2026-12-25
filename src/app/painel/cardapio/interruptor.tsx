type Props = {
  ligado: boolean;
  texto: string;
  /** Nome completo para leitores de tela, quando o texto sozinho não basta. */
  rotulo?: string;
  desativado?: boolean;
  aoTocar: () => void;
  className?: string;
};

export function Interruptor({
  ligado,
  texto,
  rotulo,
  desativado,
  aoTocar,
  className = "",
}: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      disabled={desativado}
      onClick={aoTocar}
      className={`flex min-h-11 items-center gap-2 text-left font-medium ${className}`}
    >
      <span
        aria-hidden
        className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 ${
          ligado ? "justify-end bg-green-700" : "justify-start bg-stone-500"
        }`}
      >
        <span className="size-5 rounded-full bg-white" />
      </span>
      {texto}
    </button>
  );
}
