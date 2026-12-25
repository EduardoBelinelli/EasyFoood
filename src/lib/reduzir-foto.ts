const LADO_MAXIMO = 1200;

/**
 * Só no navegador. Devolve uma cópia em JPEG com no máximo 1200px no maior
 * lado. Dá erro se o arquivo não for uma imagem que o navegador saiba abrir.
 */
export async function reduzirFoto(arquivo: File): Promise<File> {
  const imagem = await createImageBitmap(arquivo);
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height));
  const tela = document.createElement("canvas");
  tela.width = Math.max(1, Math.round(imagem.width * escala));
  tela.height = Math.max(1, Math.round(imagem.height * escala));

  const pincel = tela.getContext("2d");
  if (!pincel) throw new Error("O navegador não conseguiu preparar a foto.");
  // JPEG não tem transparência: sem isto, o fundo de um PNG ficaria preto.
  pincel.fillStyle = "white";
  pincel.fillRect(0, 0, tela.width, tela.height);
  pincel.drawImage(imagem, 0, 0, tela.width, tela.height);
  imagem.close();

  const reduzida = await new Promise<Blob | null>((pronto) =>
    tela.toBlob(pronto, "image/jpeg", 0.85),
  );
  if (!reduzida) throw new Error("O navegador não conseguiu preparar a foto.");
  return new File([reduzida], "foto.jpg", { type: "image/jpeg" });
}
