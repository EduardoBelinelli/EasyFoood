import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { configSupabase } from "./config";

/** Acesso pelo servidor em nome do restaurante logado. O RLS vale normalmente. */
export async function criarClienteServidor() {
  const config = configSupabase();
  if (!config) throw new Error("Falta configurar o Supabase. Veja o README.");
  const cookieStore = await cookies();

  return createServerClient(config.url, config.chave, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(novos) {
        try {
          for (const { name, value, options } of novos) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Páginas não podem gravar cookies. Quem renova a sessão é o src/proxy.ts.
        }
      },
    },
  });
}
