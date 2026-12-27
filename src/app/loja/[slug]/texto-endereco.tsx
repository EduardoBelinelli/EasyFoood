import type { EnderecoFavorito } from "@/lib/conta-cliente";

/** Igual em Perfil e ao finalizar o pedido. */
export function TextoEndereco({ endereco }: { endereco: EnderecoFavorito }) {
  const { rua, numero, bairro, referencia } = endereco;
  return (
    <>
      <span className="font-medium">
        {rua}, {numero} - {bairro}
      </span>
      {referencia && (
        <span className="block text-sm text-stone-600">
          Ponto de referência: {referencia}
        </span>
      )}
    </>
  );
}
