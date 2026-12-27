import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { buscarLoja } from "@/lib/conta-cliente";
import { temChaveSecreta } from "@/lib/supabase/secreta";

/**
 * Layout das telas que têm loading.tsx: confere a loja antes de a resposta começar. Na
 * página já seria tarde para responder 404.
 */
export default async function ExigirLoja({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (temChaveSecreta() && !(await buscarLoja(slug))) notFound();
  return children;
}
