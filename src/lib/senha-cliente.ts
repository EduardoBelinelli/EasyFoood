import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const TAMANHO = 32;

function calcular(senha: string, sal: Buffer): Promise<Buffer> {
  return new Promise((pronto, falhou) => {
    scrypt(senha, sal, TAMANHO, { N: 2 ** 14, r: 8, p: 5 }, (erro, hash) =>
      erro ? falhou(erro) : pronto(hash),
    );
  });
}

const juntar = (sal: Buffer, hash: Buffer) =>
  `${sal.toString("base64url")}.${hash.toString("base64url")}`;

/** O que vai para o banco: o sal, sorteado para cada conta, e o resultado. */
export async function protegerSenha(senha: string): Promise<string> {
  const sal = randomBytes(16);
  return juntar(sal, await calcular(senha, sal));
}

// Não é o resultado de senha nenhuma.
const NENHUMA = juntar(randomBytes(16), randomBytes(TAMANHO));

/** Sem conta (null), calcula do mesmo jeito: o tempo de resposta não denuncia. */
export async function senhaConfere(
  senha: string,
  guardada: string | null,
): Promise<boolean> {
  const [sal, hash] = (guardada ?? NENHUMA)
    .split(".")
    .map((parte) => Buffer.from(parte, "base64url"));
  const igual = timingSafeEqual(await calcular(senha, sal), hash);
  return igual && guardada !== null;
}
