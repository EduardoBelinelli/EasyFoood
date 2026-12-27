import { MenuCliente } from "@/componentes/menu-cliente";
import { buscarLoja } from "@/lib/conta-cliente";
import { temChaveSecreta } from "@/lib/supabase/secreta";

/** O menu fica aqui para não ser refeito entre o cardápio, Cupons, Meus pedidos e Perfil. */
export default async function LayoutLojaCliente({
  children,
  params,
}: LayoutProps<"/loja/[slug]">) {
  const { slug } = await params;
  const existe = temChaveSecreta() && (await buscarLoja(slug));

  return (
    <>
      {existe && <MenuCliente slug={slug} />}
      {children}
    </>
  );
}
