/**
 * Para a janela que ocupa a tela toda no celular: trava a rolagem da página de
 * trás e informa ao CSS (.janela-cheia) a parte visível da tela, que encolhe
 * quando o teclado abre. Devolve a função que desfaz tudo.
 */
export function prepararJanelaCheia(janela: HTMLDialogElement): () => void {
  const raiz = document.documentElement;
  // Ocupa o lugar da barra de rolagem, para a página de trás não andar de lado.
  raiz.style.paddingRight = `${window.innerWidth - raiz.clientWidth}px`;
  raiz.style.overflow = "hidden";

  const tela = window.visualViewport;
  function ajustar() {
    // Com zoom, a parte visível também encolhe, mas não é por causa do teclado.
    if (!tela || tela.scale > 1.01) return;
    janela.style.setProperty("--topo", `${tela.offsetTop}px`);
    janela.style.setProperty("--altura", `${tela.height}px`);
  }
  ajustar();
  tela?.addEventListener("resize", ajustar);
  tela?.addEventListener("scroll", ajustar);

  return () => {
    tela?.removeEventListener("resize", ajustar);
    tela?.removeEventListener("scroll", ajustar);
    raiz.style.overflow = "";
    raiz.style.paddingRight = "";
  };
}
