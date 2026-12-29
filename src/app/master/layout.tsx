import type { Metadata } from "next";
import { AvisoSupabase } from "@/componentes/aviso-supabase";
import { exigirMaster } from "@/lib/acesso";
import { NOME_SISTEMA } from "@/lib/sistema";
import { temChaveSecreta } from "@/lib/supabase/secreta";
import { sairDoMaster } from "./acoes";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Lojas",
  robots: { index: false, follow: false },
};

/**
 * Confere o login aqui, antes de a resposta começar: na página já seria tarde para responder
 * 404. O layout não é refeito a cada navegação, então a página também confere.
 */
export default async function LayoutMaster({ children }: LayoutProps<"/master">) {
  if (!temChaveSecreta()) return <AvisoSupabase />;
  await exigirMaster();

  return (
    <div className="min-h-dvh">
      <header className="flex items-center gap-x-4 border-b border-stone-200 bg-white px-4 py-2">
        <p className="min-w-0 flex-1 truncate text-lg font-bold">{NOME_SISTEMA}</p>
        <form action={sairDoMaster}>
          <button type="submit" className="botao-leve">
            Sair
          </button>
        </form>
      </header>
      <main className="mx-auto w-full max-w-3xl p-4 md:p-8">{children}</main>
    </div>
  );
}
