import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { configSupabase } from "@/lib/supabase/config";

/**
 * Só renova a sessão e devolve os cookies novos ao navegador.
 * Quem barra o acesso é cada página e cada ação, em src/lib/acesso.ts.
 */
export async function proxy(request: NextRequest) {
  let resposta = NextResponse.next({ request });
  const config = configSupabase();
  if (!config) return resposta;

  const supabase = createServerClient(config.url, config.chave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(novos, cabecalhos) {
        for (const { name, value } of novos) request.cookies.set(name, value);
        resposta = NextResponse.next({ request });
        for (const { name, value, options } of novos) {
          resposta.cookies.set(name, value, options);
        }
        // Impedem que um cache guarde a sessão de um restaurante e a entregue a outro.
        for (const [nome, valor] of Object.entries(cabecalhos)) {
          resposta.headers.set(nome, valor);
        }
      },
    },
  });

  try {
    await supabase.auth.getClaims();
  } catch (erro) {
    console.error("Falha ao renovar a sessão:", erro);
  }
  return resposta;
}

export const config = { matcher: ["/painel/:path*", "/master/:path*", "/entrar"] };
