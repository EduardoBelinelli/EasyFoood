import type { Metadata } from "next";
import Link from "next/link";
import { acessoEncerrado, buscarLoja, exigirUsuario } from "@/lib/acesso";
import { configSupabase } from "@/lib/supabase/config";
import { mostrarTelefone, telefoneDoSupabase } from "@/lib/telefone";
import { AcessoEncerrado } from "../acesso-encerrado";

export const metadata: Metadata = { title: "Perfil" };

const ACESSOS = { dono: "Dono", funcionario: "Funcionário", master: "Master" };

/** Só para leitura. O usuário e o telefone já vêm no login: nenhuma ida a mais. */
export default async function PaginaPerfil() {
  if (!configSupabase()) return null; // o layout mostra o aviso
  const { app_metadata, phone } = await exigirUsuario();
  if (await acessoEncerrado()) return <AcessoEncerrado />;
  const loja = await buscarLoja();
  const usuario: unknown = app_metadata?.usuario;
  const telefone = telefoneDoSupabase(phone);

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Perfil</h1>
      <dl className="cartao flex flex-col gap-3">
        <Dado
          nome="Nome de usuário"
          // Só falta em login antigo, de antes do "npm run logins".
          valor={typeof usuario === "string" && usuario ? usuario : "Não informado"}
        />
        <Dado
          nome="Telefone"
          valor={telefone ? mostrarTelefone(telefone) : "Não informado"}
        />
        <Dado
          nome="Acesso"
          valor={ACESSOS[loja?.papel ?? "dono"]}
        />
        <Dado nome="Loja" valor={loja?.nome ?? "Nenhuma loja cadastrada"}>
          {loja && loja.papel !== "funcionario" && (
            <Link
              href="/painel/loja"
              className="botao-leve mt-2 border border-stone-300"
            >
              Abrir dados da loja
            </Link>
          )}
        </Dado>
      </dl>
    </>
  );
}

function Dado({
  nome,
  valor,
  children,
}: {
  nome: string;
  valor: string;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-stone-600">{nome}</dt>
      <dd className="font-semibold wrap-anywhere">{valor}</dd>
      {children && <dd>{children}</dd>}
    </div>
  );
}
