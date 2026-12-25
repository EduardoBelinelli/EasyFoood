import "server-only";
import { createClient } from "@supabase/supabase-js";
import { configSupabase } from "./config";

/** As telas do cliente dependem da chave secreta; sem ela, mostram o aviso de configuração. */
export function temChaveSecreta(): boolean {
  return Boolean(configSupabase() && process.env.SUPABASE_SECRET_KEY?.trim());
}

/**
 * Acesso com a chave secreta: IGNORA o RLS e enxerga todas as lojas.
 * Só para código de servidor que confere por conta própria o que pode fazer.
 */
export function criarClienteSecreto() {
  const config = configSupabase();
  const chaveSecreta = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!config || !chaveSecreta) {
    throw new Error("Falta configurar o Supabase. Veja o README.");
  }
  return createClient(config.url, chaveSecreta, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
