"use client";

export default function TelaDeErro() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6 text-center">
      <h1 className="text-xl font-semibold">
        Não consegui carregar esta página. Tente de novo.
      </h1>
      <button
        type="button"
        className="botao"
        onClick={() => window.location.reload()}
      >
        Tentar de novo
      </button>
    </main>
  );
}
