import Link from "next/link";
import { NOME_SISTEMA } from "@/lib/sistema";

export default function PaginaInicial() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6 text-center">
      <h1 className="text-4xl font-bold">{NOME_SISTEMA}</h1>
      <Link href="/entrar" className="botao">
        Entrar no painel
      </Link>
    </main>
  );
}
