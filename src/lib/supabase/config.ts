/** Endereço e chave publicável do Supabase, ou null se ainda não foram preenchidos. */
export function configSupabase(): { url: string; chave: string } | null {
  // Precisam ser escritas por extenso: é assim que o Next as leva ao navegador.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const chave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !chave || !URL.canParse(url)) return null;
  return { url, chave };
}
