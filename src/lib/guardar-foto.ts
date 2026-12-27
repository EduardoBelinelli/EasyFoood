import "server-only";
import { after } from "next/server";
import {
  BUCKET_FOTOS,
  ERRO_ENVIAR_FOTO,
  ERRO_FORMATO_FOTO,
  TAMANHO_MAXIMO_FOTO,
  tipoDaFoto,
} from "./foto";
import type { criarClienteServidor } from "./supabase/servidor";

type Supabase = Awaited<ReturnType<typeof criarClienteServidor>>;
type FotoConferida = { bytes: Uint8Array; tipo: string };

/** Confere tamanho e formato pelo conteúdo, sem confiar no que o navegador disse. */
export async function conferirFoto(
  foto: unknown,
): Promise<({ ok: true } & FotoConferida) | { ok: false; erro: string }> {
  if (!(foto instanceof Blob) || foto.size > TAMANHO_MAXIMO_FOTO) {
    return { ok: false, erro: ERRO_ENVIAR_FOTO };
  }
  const bytes = new Uint8Array(await foto.arrayBuffer());
  const tipo = tipoDaFoto(bytes);
  return tipo
    ? { ok: true, bytes, tipo }
    : { ok: false, erro: ERRO_FORMATO_FOTO };
}

/** Devolve o caminho para gravar no banco, ou null se o envio falhar. */
export async function enviarFoto(
  supabase: Supabase,
  lojaId: string,
  { bytes, tipo }: FotoConferida,
): Promise<string | null> {
  const caminho = `${lojaId}/${crypto.randomUUID()}`;
  const { error } = await supabase.storage
    .from(BUCKET_FOTOS)
    // O nome nunca se repete, então o navegador pode guardar por um ano.
    .upload(caminho, bytes, { contentType: tipo, cacheControl: "31536000" });
  if (!error) return caminho;
  console.error("Falha ao enviar a foto:", error.message);
  return null;
}

/** Só depois de o banco confirmar. Se falhar, sobra um arquivo sem uso, e nada quebra. */
export async function apagarFoto(supabase: Supabase, ...caminhos: string[]) {
  const { error } = await supabase.storage.from(BUCKET_FOTOS).remove(caminhos);
  if (error) console.error("Falha ao apagar a foto:", error.message);
}

/** Para a foto antiga, depois de gravar: a pessoa não espera o Storage. */
export function apagarFotoDepois(supabase: Supabase, ...caminhos: string[]) {
  if (caminhos.length > 0) after(() => apagarFoto(supabase, ...caminhos));
}
