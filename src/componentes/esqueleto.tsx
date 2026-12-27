/** O lugar do conteúdo enquanto a tela carrega. */
export function Esqueleto() {
  return (
    <div role="status">
      <span className="sr-only">Carregando...</span>
      <div aria-hidden className="flex animate-pulse flex-col gap-4 motion-reduce:animate-none">
        <div className="mb-2 h-8 w-40 rounded-lg bg-stone-200" />
        <div className="h-24 rounded-xl bg-stone-200" />
        <div className="h-24 rounded-xl bg-stone-200" />
        <div className="h-24 rounded-xl bg-stone-200" />
      </div>
    </div>
  );
}
