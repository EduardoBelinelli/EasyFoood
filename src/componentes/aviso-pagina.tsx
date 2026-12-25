export function AvisoPagina({ children }: { children: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6 text-center">
      <h1 className="text-xl font-semibold">{children}</h1>
    </main>
  );
}
