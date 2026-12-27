import { AvisoSupabase } from "@/componentes/aviso-supabase";
import { InterruptorLoja } from "@/componentes/interruptor-loja";
import { MenuPainel } from "@/componentes/menu-painel";
import { buscarLoja } from "@/lib/acesso";
import { NOME_SISTEMA } from "@/lib/sistema";
import { configSupabase } from "@/lib/supabase/config";
import { sair } from "./acoes";

export const dynamic = "force-dynamic";

// O layout não é refeito a cada navegação. Por isso cada página também confere o login.
export default async function LayoutPainel({ children }: LayoutProps<"/painel">) {
  if (!configSupabase()) return <AvisoSupabase />;
  const loja = await buscarLoja();

  return (
    // data-urgencia: a tela Pedidos, com a aba Urgência aberta e algum pedido nela.
    <div className="min-h-dvh pb-barra has-data-urgencia:bg-red-800">
      {loja && <MenuPainel funcionario={loja.papel === "funcionario"} />}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-stone-200 bg-white px-4 py-2">
        <p className="min-w-0 flex-1 truncate text-lg font-bold">
          {loja?.nome ?? NOME_SISTEMA}
        </p>
        <form action={sair} className="md:order-last">
          <button type="submit" className="botao-leve">
            Sair
          </button>
        </form>
        {loja && <InterruptorLoja aberta={loja.aberta} />}
      </header>
      {/* A tela Pedidos se marca com data-tela-larga para caber cinco colunas. */}
      <main className="mx-auto w-full max-w-3xl p-4 has-data-tela-larga:max-w-400 md:p-8">
        {children}
      </main>
    </div>
  );
}
