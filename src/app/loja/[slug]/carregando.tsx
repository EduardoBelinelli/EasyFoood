import { Esqueleto } from "@/componentes/esqueleto";

/** Em Cupons, em Meus pedidos e em Perfil. No cardápio não: lá, a loja que não existe responde 404. */
export default function Carregando() {
  return (
    <div className="min-h-dvh bg-stone-100">
      <main className="mx-auto w-full max-w-2xl p-4 pb-barra">
        <Esqueleto />
      </main>
    </div>
  );
}
