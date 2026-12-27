"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Janela } from "@/componentes/janela";
import { CORES } from "@/lib/aparencia";
import { categoriaMarcada, filtrarCardapio, TODOS, type Filtro } from "@/lib/busca";
import { adicionarItem, MAXIMO_LINHAS, substituirItem } from "@/lib/carrinho";
import { outrosProdutos } from "@/lib/compre-tambem";
import type { CardapioCliente, ProdutoCliente } from "@/lib/dados-cliente";
import { novaChaveEnvio } from "@/lib/pedido";
import { codigosGuardados } from "@/lib/pedidos-navegador";
import { mostrarTelefone } from "@/lib/telefone";
import { BotaoCarrinho } from "./botao-carrinho";
import { Carrinho } from "./carrinho";
import { apagarRecado, recadoParaAbrir } from "./carrinho-repetido";
import { CartaoProduto } from "./cartao-produto";
import { DetalhesProduto } from "./detalhes-produto";
import { Finalizar, type ContaNoPedido, type DigitadoNaTela } from "./finalizar";
import { TopoLoja } from "./topo-loja";
import { useCarrinho } from "./usar-carrinho";
import { useCupom } from "./usar-cupom";
import { useTelaLarga } from "./usar-tela-larga";

const FECHADA = "Estamos fechados agora.";

type Props = {
  cardapio: CardapioCliente;
  /** Vazia para quem não entrou. */
  conta?: ContaNoPedido | null;
};

export function LojaCliente({ cardapio, conta }: Props) {
  const { slug, aberta, categorias } = cardapio;
  const produtos = useMemo(
    () => categorias.flatMap((categoria) => categoria.produtos),
    [categorias],
  );
  const carrinho = useCarrinho(slug, produtos);
  // Quem veio de "Pedir de novo" ou de "Usar cupom" encontra o carrinho aberto.
  const [fora] = useState(() => recadoParaAbrir(slug));
  const [janela, setJanela] = useState<
    | { produto: ProdutoCliente; editando?: number } // a posição no carrinho
    | "carrinho"
    | "finalizar"
    | null
  >(fora ? "carrinho" : null);
  // Ficam aqui, e não no formulário, para sobreviver a uma ida ao carrinho.
  const [digitado, setDigitado] = useState<DigitadoNaTela>({
    nome: conta?.nome ?? "",
    telefone: mostrarTelefone(conta?.telefone ?? ""),
    tipo: "entrega", // sem entrega na loja, a tela mostra só a retirada
    cep: "",
    bairroId: "",
    rua: "",
    numero: "",
    referencia: "",
    observacao: "",
  });
  const cupom = useCupom(slug, carrinho, digitado.telefone);
  const [filtro, setFiltro] = useState(TODOS);
  const busca = "busca" in filtro ? filtro.busca : "";
  const marcada = categoriaMarcada(categorias, filtro);
  const encontradas = useMemo(
    () => filtrarCardapio(categorias, filtro),
    [categorias, filtro],
  );
  const lista = useRef<HTMLDivElement>(null);
  const faixa = useRef<HTMLDivElement>(null);
  const telaLarga = useTelaLarga();
  const envio = useRef({ conteudo: "", chave: "" });

  useEffect(() => {
    apagarRecado(slug);
    codigosGuardados(slug); // apaga da lista os pedidos que venceram
  }, [slug]);

  // Põe o botão marcado no meio da faixa, sem mexer na rolagem da página.
  useEffect(() => {
    const botao = faixa.current?.querySelector('[aria-pressed="true"]');
    if (!faixa.current || !botao) return;
    const area = faixa.current.getBoundingClientRect();
    const alvo = botao.getBoundingClientRect();
    faixa.current.scrollLeft += alvo.left - area.left - (area.width - alvo.width) / 2;
  }, [filtro]);

  function chaveDoEnvio(conteudo: string) {
    if (envio.current.conteudo !== conteudo) {
      envio.current = { conteudo, chave: novaChaveEnvio() };
    }
    return envio.current.chave;
  }

  function filtrar(novo: Filtro) {
    setFiltro(novo);
    // Quem filtra com a lista já rolada vê os produtos desde o primeiro.
    if (lista.current && lista.current.getBoundingClientRect().top < 0) {
      lista.current.scrollIntoView();
    }
  }

  const fechar = () => setJanela(null);
  // Com o carrinho ao lado, basta fechar a janela que estava aberta.
  const voltarAoCarrinho = () => setJanela(telaLarga ? null : "carrinho");
  const editar = (editando: number) =>
    setJanela({ produto: carrinho.linhas[editando].produto, editando });
  const finalizar = () => {
    cupom.esquecerRecusa(); // já foi lida no carrinho
    setJanela("finalizar");
  };

  return (
    <div
      // A cor da loja vale para tudo aqui dentro, inclusive as janelas.
      style={{ "--color-destaque": CORES[cardapio.cor] } as CSSProperties}
      className="min-h-dvh bg-stone-100 pb-barra"
    >
      <TopoLoja cardapio={cardapio} />
      <div className="mx-auto max-w-7xl px-4">
        {!aberta && (
          <p role="status" className="cartao mb-4 font-medium">
            {FECHADA}
          </p>
        )}
        {cupom.codigo && carrinho.quantidade === 0 && (
          <p role="status" className="cartao mb-4 font-medium wrap-anywhere">
            Cupom {cupom.codigo} guardado. Ele entra quando você adicionar um produto.
          </p>
        )}

        {categorias.length === 0 ? (
          <main>
            <p className="cartao text-stone-600">
              O cardápio ainda está sendo montado.
            </p>
          </main>
        ) : (
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
            <div ref={lista}>
              {/* No celular, só as categorias ficam presas no alto. "z-1": acima dos
                  produtos e abaixo do menu e do botão do carrinho, que são "z-10". */}
              <div className="contents md:sticky md:top-0 md:z-1 md:flex md:gap-4 md:border-b md:border-stone-200 md:bg-stone-100 md:py-2">
                <input
                  type="search"
                  aria-label="Busque por um produto"
                  placeholder="Busque por um produto"
                  autoComplete="off"
                  enterKeyHint="search"
                  className="campo md:w-60 md:shrink-0"
                  value={busca}
                  onChange={(e) => filtrar({ busca: e.target.value })}
                />
                <div
                  ref={faixa}
                  role="group"
                  aria-label="Categorias"
                  className="sticky top-0 z-1 -mx-4 flex gap-2 overflow-x-auto border-b border-stone-200 bg-stone-100 px-4 py-2 md:static md:mx-0 md:min-w-0 md:border-b-0 md:p-0"
                >
                  {[{ id: null, nome: "Todos" }, ...categorias].map(({ id, nome }) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={id === marcada}
                      className={`flex min-h-11 max-w-60 shrink-0 items-center rounded-lg px-3 font-medium ${
                        id === marcada
                          ? "bg-destaque text-white"
                          : "text-destaque hover:bg-destaque-claro"
                      }`}
                      onClick={() => filtrar(id === null ? TODOS : { categoria: id })}
                    >
                      <span className="truncate uppercase">{nome}</span>
                    </button>
                  ))}
                </div>
              </div>
              <main className="py-4">
                <div role="status">
                  {encontradas.length === 0 && (
                    <div className="cartao flex flex-col items-start gap-2">
                      <p className="wrap-anywhere">
                        Nenhum produto encontrado para “{busca.trim()}”.
                      </p>
                      <button
                        type="button"
                        className="botao"
                        onClick={() => filtrar(TODOS)}
                      >
                        Limpar busca
                      </button>
                    </div>
                  )}
                </div>
                {encontradas.map(({ id, nome, produtos: daCategoria }) => (
                  <section key={id} className="mb-6">
                    <h2 className="mb-2 text-lg font-bold wrap-anywhere uppercase">{nome}</h2>
                    <ul className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
                      {daCategoria.map((produto) => (
                        <li key={produto.id}>
                          <CartaoProduto
                            produto={produto}
                            fotoJa={[produtos[0]?.id, produtos[1]?.id].includes(produto.id)}
                            aoAbrir={() => setJanela({ produto })}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </main>
            </div>
            <aside
              aria-labelledby="titulo-carrinho"
              className="cartao sticky top-4 hidden max-h-[calc(100dvh-2rem)] self-start overflow-y-auto lg:block"
            >
              <h2 id="titulo-carrinho" className="mb-4 text-xl font-bold">
                Seu carrinho
              </h2>
              <Carrinho
                carrinho={carrinho}
                cupom={cupom}
                fora={fora}
                impedimento={aberta ? null : FECHADA}
                aoEditar={editar}
                aoContinuar={finalizar}
              />
            </aside>
          </div>
        )}
      </div>

      {aberta && carrinho.quantidade > 0 && (
        <BotaoCarrinho
          quantidade={carrinho.quantidade}
          subtotal={carrinho.subtotal}
          aoAbrir={() => setJanela("carrinho")}
        />
      )}

      {janela === "carrinho" && !telaLarga && (
        <Janela titulo="Seu carrinho" travada={false} aoFechar={fechar}>
          <Carrinho
            carrinho={carrinho}
            cupom={cupom}
            fora={fora}
            aoEditar={editar}
            aoContinuar={finalizar}
            aoFechar={fechar}
          />
        </Janela>
      )}
      {janela === "finalizar" && (
        <Finalizar
          cardapio={cardapio}
          carrinho={carrinho}
          cupom={cupom}
          conta={conta}
          digitado={digitado}
          aoMudar={(parte) =>
            setDigitado((antes) => ({
              ...antes,
              ...(typeof parte === "function" ? parte(antes) : parte),
            }))
          }
          chaveDoEnvio={chaveDoEnvio}
          aoVoltar={voltarAoCarrinho}
        />
      )}
      {typeof janela === "object" && janela && (
        <DetalhesProduto
          key={janela.produto.id} // outro produto começa do zero
          produto={janela.produto}
          item={
            janela.editando === undefined
              ? undefined
              : carrinho.itens[janela.editando]
          }
          impedimento={
            !aberta
              ? FECHADA
              : janela.editando === undefined &&
                  carrinho.linhas.length >= MAXIMO_LINHAS
                ? "Seu carrinho está cheio."
                : null
          }
          outros={
            janela.editando === undefined
              ? outrosProdutos(categorias, janela.produto.id)
              : []
          }
          aoAbrir={(produto) => setJanela({ produto })}
          aoSalvar={(item) => {
            if (janela.editando === undefined) {
              carrinho.mudar(adicionarItem(carrinho.itens, item));
              fechar();
            } else {
              carrinho.mudar(
                substituirItem(carrinho.itens, janela.editando, item),
              );
              voltarAoCarrinho();
            }
          }}
          aoFechar={janela.editando === undefined ? fechar : voltarAoCarrinho}
        />
      )}
    </div>
  );
}
