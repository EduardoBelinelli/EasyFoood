// Programa de logins do painel. Rode com: npm run logins
import { registerHooks } from "node:module";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

// O Node roda TypeScript sozinho. Só precisa saber que "./slug" é "./slug.ts", e que
// esses arquivos são módulos (sem isso, ele mostra um aviso em inglês).
registerHooks({
  resolve(alvo, contexto, seguir) {
    const nosso = alvo.startsWith(".") && contexto.parentURL?.endsWith(".ts");
    const achado = seguir(nosso ? `${alvo}.ts` : alvo, contexto);
    return achado.url.endsWith(".ts")
      ? { ...achado, format: "module-typescript" }
      : achado;
  },
});
const { programaDeLogins } = await import("./programa-logins.ts");

try {
  process.loadEnvFile(new URL("../.env.local", import.meta.url));
} catch {
  // Sem o arquivo, o programa avisa logo no começo que falta configurar.
}

// Fora de um terminal de verdade, não dá para esconder a senha enquanto é digitada.
if (!stdin.isTTY || !stdout.isTTY) {
  console.log("Abra o Terminal do Windows ou o do VS Code e rode: npm run logins");
  process.exit(1);
}

let escondendo = false;
const tela = new Writable({
  write(texto, _codificacao, pronto) {
    if (!escondendo) stdout.write(texto);
    pronto();
  },
});
// historySize 0: sem isso, a seta para cima mostraria a senha na pergunta seguinte.
const leitor = createInterface({
  input: stdin,
  output: tela,
  terminal: true,
  historySize: 0,
});
// Ctrl + C, ou o fim do programa.
leitor.on("close", () => process.exit());

process.exitCode = await programaDeLogins({
  escrever: (texto) => console.log(texto),
  perguntar: (texto) => leitor.question(texto),
  async perguntarSenha(texto) {
    stdout.write(texto);
    escondendo = true;
    try {
      return await leitor.question("");
    } finally {
      escondendo = false;
      stdout.write("\n");
    }
  },
});
leitor.close();
