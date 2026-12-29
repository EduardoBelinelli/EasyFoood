import Link from "next/link";
import { AvisoSupabase } from "@/componentes/aviso-supabase";
import { InterruptorLoja } from "@/componentes/interruptor-loja";
import { MenuPainel } from "@/componentes/menu-painel";
import { buscarLoja } from "@/lib/acesso";
import { NOME_SISTEMA } from "@/lib/sistema";
import { configSupabase } from "@/lib/supabase/config";
import { sairDoMaster } from "../master/acoes";
import { sair } from "./acoes";
import { GuardaLoja } from "./guarda-loja";

export const dynamic = "force-dynamic";

// O layout não é refeito a cada navegação. Por isso cada página também confere o login.
export default async function LayoutPainel({ children }: LayoutProps<"/painel">) {
  if (!configSupabase()) return <AvisoSupabase />;
  const loja = await buscarLoja();
  const master = loja?.papel === "master";

  return (
    // data-urgencia: a tela Pedidos, com a aba Urgência aberta e algum pedido nela.
    <div className="min-h-dvh pb-barra has-data-urgencia:bg-red-800">
      {loja && <MenuPainel funcionario={loja.papel === "funcionario"} />}
      {master && (
        // Presa no topo: rolando a página, o nome da loja aberta continua à vista.
        <div className="sticky top-0 z-10 flex items-center gap-3 bg-[#181818] py-1 pr-2 pl-4 text-white">
          <GuardaLoja lojaId={loja.id} />
          <div className="min-w-0 flex-1 text-sm">
            <p className="text-stone-300">Acesso master</p>
            <p className="leading-tight font-bold wrap-anywhere">{loja.nome}</p>
          </div>
          <Link
            href="/master"
            prefetch={false}
            className="botao-leve shrink-0 border border-stone-500 text-white hover:bg-[#3a3a3a] focus-visible:outline-white"
          >
            Trocar de loja
          </Link>
        </div>
      )}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-stone-200 bg-white px-4 py-2">
        <p className="min-w-0 flex-1 truncate text-lg font-bold">
          {/* Para o master, o nome da loja já está na faixa de cima, sem corte. */}
          {loja && !master ? loja.nome : NOME_SISTEMA}
        </p>
        <form action={master ? sairDoMaster : sair} className="md:order-last">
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
