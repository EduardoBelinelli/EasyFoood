import { configSupabase } from "./supabase/config";

export const BUCKET_FOTOS = "produtos";
/** Mesmo limite do bucket, em sql/002_fotos.sql. */
export const TAMANHO_MAXIMO_FOTO = 2 * 1024 * 1024;
export const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"];

export const ERRO_FORMATO_FOTO = "Use uma foto JPG, PNG ou WebP.";
export const ERRO_ENVIAR_FOTO = "Não consegui enviar a foto. Tente de novo.";

/** O banco guarda só o caminho; o endereço completo é montado aqui. */
export function enderecoFoto(caminho: string): string {
  return `${configSupabase()?.url.replace(/\/+$/, "")}/storage/v1/object/public/${BUCKET_FOTOS}/${caminho}`;
}

/** Descobre o formato pelos primeiros bytes, sem confiar no tipo informado. */
export function tipoDaFoto(bytes: Uint8Array): string | null {
  const letras = (inicio: number, fim: number) =>
    String.fromCharCode(...bytes.subarray(inicio, fim));

  if (letras(0, 3) === "\xff\xd8\xff") return "image/jpeg";
  if (letras(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (letras(0, 4) === "RIFF" && letras(8, 12) === "WEBP") return "image/webp";
  return null;
}
