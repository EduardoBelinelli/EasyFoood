/** Diz às abas deste navegador qual loja o master abriu por último. Não é segredo. */
export const COOKIE_DA_LOJA = "loja-do-master";
/** Vai em cada pedido do painel do master: a loja da tela de onde ele saiu. */
export const CABECALHO_DA_LOJA = "x-loja-do-master";

/**
 * Se o master trocar de loja em outra aba, ou sair, esta aqui se recarrega antes de aceitar
 * qualquer toque. O que escapar daqui o servidor recusa: telaEmDia, em acesso.ts. Devolve
 * como parar de vigiar.
 */
export function vigiarLoja(lojaId: string): () => void {
  let recarregando = false;

  function emDia(): boolean {
    if (recarregando) return false;
    if (document.cookie.split("; ").includes(`${COOKIE_DA_LOJA}=${lojaId}`)) return true;
    recarregando = true;
    document.documentElement.hidden = true; // nada da outra loja continua à vista
    window.location.reload();
    return false;
  }

  function barrar(evento: Event) {
    if (emDia()) return;
    evento.preventDefault();
    evento.stopImmediatePropagation();
  }

  const buscarNormal = window.fetch;
  /** As ações e as páginas do Next também passam por aqui. */
  window.fetch = (alvo, opcoes) => {
    const pedido = alvo instanceof Request ? alvo : null;
    const { origin } = new URL(pedido?.url ?? String(alvo), window.location.href);
    if (origin !== window.location.origin) return buscarNormal(alvo, opcoes);
    if (!emDia()) return new Promise(() => {}); // a página já está recarregando
    const headers = new Headers(opcoes?.headers ?? pedido?.headers);
    headers.set(CABECALHO_DA_LOJA, lojaId);
    return buscarNormal(alvo, { ...opcoes, headers });
  };

  const toques = ["pointerdown", "click", "keydown", "submit"];
  const voltas = ["pageshow", "focus", "visibilitychange"];
  for (const nome of toques) window.addEventListener(nome, barrar, true);
  for (const nome of voltas) window.addEventListener(nome, emDia);
  const relogio = setInterval(emDia, 1000); // duas janelas lado a lado
  emDia(); // o botão Voltar pode ter trazido uma tela guardada

  return () => {
    window.fetch = buscarNormal;
    for (const nome of toques) window.removeEventListener(nome, barrar, true);
    for (const nome of voltas) window.removeEventListener(nome, emDia);
    clearInterval(relogio);
  };
}
