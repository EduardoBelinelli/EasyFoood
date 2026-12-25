import { createBrowserClient } from "@supabase/ssr";
import { configSupabase } from "./config";

/** Acesso pelo navegador, com a chave publicável e o login do restaurante. */
export function criarClienteNavegador() {
  const config = configSupabase();
  if (!config) throw new Error("Falta configurar o Supabase. Veja o README.");
  return createBrowserClient(config.url, config.chave);
}
