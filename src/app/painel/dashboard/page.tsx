import type { Metadata } from "next";
import Link from "next/link";
import { buscarNumeros, lerPeriodo, PERIODOS, type Numeros } from "@/lib/dashboard";
import { centavosParaTexto } from "@/lib/dinheiro";
import { configSupabase } from "@/lib/supabase/config";
import { AtualizarAoVoltar, TentarDeNovo } from "./atualizar";
import { CarregandoPeriodo } from "./carregando-periodo";

export const metadata: Metadata = { title: "Dashboard" };

export default async function PaginaDashboard({
  searchParams,
}: PageProps<"/painel/dashboard">) {
  if (!configSupabase()) return null; // o layout mostra o aviso
  const periodo = lerPeriodo((await searchParams).periodo);
  const agora = new Date();
  const numeros = await buscarNumeros(periodo, agora); // também exige o dono

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Dashboard</h1>
      <nav aria-label="Período" className="mb-4 flex gap-1">
        {PERIODOS.map(({ id, nome }) => (
          <Link
            key={id}
            href={`/painel/dashboard?periodo=${id}`}
            aria-current={id === periodo ? "page" : undefined}
            className={`relative inline-flex min-h-11 items-center rounded-lg px-4 py-2 font-semibold whitespace-nowrap ${
              id === periodo
                ? "bg-destaque-claro text-destaque"
                : "text-stone-700 hover:bg-stone-100"
            }`}
          >
            {nome}
            <CarregandoPeriodo />
          </Link>
        ))}
      </nav>
      {numeros ? (
        <Cartoes numeros={numeros} />
      ) : (
        <div role="alert" className="cartao">
          <p className="mb-4">Não consegui carregar os números.</p>
          <TentarDeNovo />
        </div>
      )}
      <AtualizarAoVoltar buscadoEm={agora.getTime()} />
    </>
  );
}

function Cartoes({ numeros }: { numeros: Numeros }) {
  const dinheiro = [
    ["Total da loja", numeros.subtotal_centavos, "Só os produtos, já com os descontos"],
    ["Taxas de entrega", numeros.taxa_entrega_centavos, "Só as entregas"],
    ["Total geral", numeros.total_centavos, "Loja + entregas"],
  ] as const;
  const pedidos = [
    ["Pedidos feitos", numeros.pedidos_feitos],
    ["Pedidos finalizados", numeros.pedidos_finalizados],
  ] as const;

  return (
    <>
      {numeros.pedidos_feitos === 0 && (
        <p className="mb-4 text-stone-700">Nenhum pedido neste período.</p>
      )}
      <dl className="grid gap-4 md:grid-cols-3">
        {dinheiro.map(([nome, centavos, detalhe]) => (
          <div key={nome} className="cartao @container">
            <dt className="font-semibold">{nome}</dt>
            {/* A letra acompanha a largura do cartão: valor grande não corta. */}
            <dd className="my-1 text-[min(1.875rem,12cqi)] leading-tight font-bold whitespace-nowrap">
              {centavosParaTexto(centavos)}
            </dd>
            <dd className="text-sm text-stone-600">{detalhe}</dd>
          </div>
        ))}
      </dl>
      <dl className="mt-4 grid grid-cols-2 gap-4">
        {pedidos.map(([nome, quantos]) => (
          <div key={nome} className="cartao">
            <dt className="text-sm font-medium text-stone-700">{nome}</dt>
            <dd className="mt-1 text-lg font-semibold">
              {quantos.toLocaleString("pt-BR")}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-stone-600">
        Pedidos cancelados contam em Pedidos feitos, mas não entram nos valores.
      </p>
    </>
  );
}
