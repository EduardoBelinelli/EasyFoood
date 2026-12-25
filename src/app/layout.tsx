import type { Metadata } from "next";
import { NOME_SISTEMA } from "@/lib/sistema";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: NOME_SISTEMA, template: `%s | ${NOME_SISTEMA}` },
  description: "Cardápio e pedidos para lanchonetes de bairro.",
};

export default function LayoutRaiz({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
