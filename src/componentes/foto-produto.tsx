import Image from "next/image";

/** Foto inteira num espaço quadrado, ou um espaço neutro quando não há foto. */
export function FotoProduto({ src, lado }: { src: string | null; lado: number }) {
  const tamanho = { width: lado, height: lado };
  if (!src) {
    return (
      <div aria-hidden style={tamanho} className="shrink-0 rounded-lg bg-stone-200" />
    );
  }
  // unoptimized: a foto já foi reduzida antes do envio.
  return (
    <Image
      unoptimized
      src={src}
      alt=""
      {...tamanho}
      style={tamanho}
      className="shrink-0 rounded-lg bg-white object-contain"
    />
  );
}
