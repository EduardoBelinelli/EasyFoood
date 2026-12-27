"use client";

import { unstable_rethrow } from "next/navigation";
import {
  useId,
  useRef,
  useState,
  useTransition,
  type InputHTMLAttributes,
  type SubmitEvent,
} from "react";
import type { Loja } from "@/lib/acesso";
import { cepCompleto, mascararCep, perguntarCep, type LugarDoCep } from "@/lib/cep";
import {
  validarDadosLoja,
  type DigitadoLoja,
  type ErrosLoja,
} from "@/lib/dados-loja";
import { centavosParaTexto, textoParaCentavos } from "@/lib/dinheiro";
import { nomeParaSlug, TAMANHO_MAXIMO_SLUG } from "@/lib/slug";
import { salvarLoja } from "./acoes";
import { ERRO_CEP, ERRO_CEP_NAO_EXISTE, ERRO_SALVAR } from "./mensagens";

/** Como o endereço está gravado. Null se a loja não tem CEP. */
const lugarSalvo = (loja: Loja | null): LugarDoCep | null =>
  loja?.cep
    ? {
        rua: loja.endereco_rua,
        bairro: loja.endereco_bairro,
        cidade: loja.endereco_cidade,
        estado: loja.endereco_estado,
      }
    : null;

export function FormularioLoja({ loja }: { loja: Loja | null }) {
  const [digitado, setDigitado] = useState<DigitadoLoja>({
    nome: loja?.nome ?? "",
    slug: loja?.slug ?? "",
    telefone: loja?.telefone ?? "",
    cep: mascararCep(loja?.cep ?? ""),
    numero: loja?.endereco_numero ?? "",
    rua: loja?.endereco_rua ?? "",
    bairro: loja?.endereco_bairro ?? "",
    aceitaEntrega: loja?.aceita_entrega ?? false,
    pedidoMinimo: loja?.pedido_minimo_centavos
      ? centavosParaTexto(loja.pedido_minimo_centavos)
      : "",
  });
  // Enquanto a pessoa não mexer no endereço do cardápio, ele acompanha o nome.
  const [slugManual, setSlugManual] = useState(false);
  // Null até o CEP ser encontrado. O que ele trouxe não pode ser digitado por cima.
  const [lugar, setLugar] = useState(() => lugarSalvo(loja));
  const [buscando, setBuscando] = useState(false);
  const pergunta = useRef(0); // só vale a resposta da última
  const [erros, setErros] = useState<ErrosLoja>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvou, setSalvou] = useState(false);
  const [salvando, iniciar] = useTransition();

  function mudar(parte: Partial<DigitadoLoja>) {
    setDigitado((antes) => ({ ...antes, ...parte }));
    setSalvou(false);
  }

  function mudarNome(nome: string) {
    const sugerir = !loja && !slugManual;
    mudar(sugerir ? { nome, slug: nomeParaSlug(nome) } : { nome });
  }

  function mostrar(achado: LugarDoCep) {
    pergunta.current++;
    setBuscando(false);
    setLugar(achado);
    setDigitado((antes) => ({
      ...antes,
      rua: achado.rua || antes.rua,
      bairro: achado.bairro || antes.bairro,
    }));
  }

  async function mudarCep(texto: string) {
    const cep = mascararCep(texto);
    if (cep === digitado.cep) return;
    const esta = ++pergunta.current;
    const completo = cepCompleto(cep);
    // De volta ao CEP gravado, volta também o que a pessoa tinha digitado com ele.
    const salvo = cep === mascararCep(loja?.cep ?? "") ? lugarSalvo(loja) : null;
    mudar({ cep, rua: salvo?.rua ?? "", bairro: salvo?.bairro ?? "" });
    setLugar(null);
    setErros((antes) => ({ ...antes, cep: undefined }));
    setBuscando(completo);
    if (!completo) return;

    const resposta = await perguntarCep(cep);
    if (esta !== pergunta.current) return;
    if (resposta.ok) return mostrar(resposta.lugar);
    if (salvo) return mostrar(salvo);
    setBuscando(false);
    const erro = resposta.motivo === "falha" ? ERRO_CEP : ERRO_CEP_NAO_EXISTE;
    setErros((antes) => ({ ...antes, cep: erro }));
  }

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setSalvou(false);
    setErroGeral("");
    const validacao = validarDadosLoja(digitado);
    setErros(validacao.ok ? {} : validacao.erros);
    if (!validacao.ok) return;

    iniciar(async () => {
      try {
        const resposta = await salvarLoja(digitado);
        if (resposta.lugar) mostrar(resposta.lugar);
        if (resposta.ok) {
          setSalvou(true);
        } else {
          setErros(resposta.erros);
          setErroGeral(resposta.geral ?? "");
        }
      } catch (falha) {
        unstable_rethrow(falha);
        setErroGeral(ERRO_SALVAR);
      }
    });
  }

  return (
    <form
      method="post"
      noValidate
      onSubmit={enviar}
      className="cartao flex flex-col gap-5"
    >
      {/* Trava os campos durante o envio, para nada digitado ficar de fora. */}
      <fieldset disabled={salvando} className="flex min-w-0 flex-col gap-5">
        <Campo
          rotulo="Nome da lanchonete"
          erro={erros.nome}
          autoComplete="organization"
          value={digitado.nome}
          onChange={(e) => mudarNome(e.target.value)}
        />
        <Campo
          rotulo="Endereço do cardápio"
          erro={erros.slug}
          ajuda={`/loja/${digitado.slug}`}
          aviso={
            loja && digitado.slug !== loja.slug
              ? "O link antigo para de funcionar."
              : undefined
          }
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          maxLength={TAMANHO_MAXIMO_SLUG}
          value={digitado.slug}
          onChange={(e) => {
            // Apagou tudo: volta a acompanhar o nome.
            setSlugManual(e.target.value !== "");
            mudar({ slug: e.target.value.toLowerCase() });
          }}
        />
        <Campo
          rotulo="Telefone"
          erro={erros.telefone}
          ajuda="Use um número com WhatsApp. É para ele que o cliente envia o comprovante."
          type="tel"
          autoComplete="tel"
          value={digitado.telefone}
          onChange={(e) => mudar({ telefone: e.target.value })}
        />
        {loja?.endereco && !loja.cep && (
          <div className="wrap-anywhere">
            <p className="font-medium">Endereço atual</p>
            <p>{loja.endereco}</p>
            <p className="text-sm text-stone-600">
              Informe o CEP para atualizar o endereço.
            </p>
          </div>
        )}
        <Campo
          rotulo="CEP"
          erro={erros.cep}
          ajuda={buscando ? "Buscando o CEP..." : undefined}
          inputMode="numeric"
          autoComplete="postal-code"
          placeholder="00000-000"
          value={digitado.cep}
          onChange={(e) => mudarCep(e.target.value)}
        />
        {digitado.cep && (
          <Campo
            rotulo="Número"
            erro={erros.numero}
            autoComplete="off"
            value={digitado.numero}
            onChange={(e) => mudar({ numero: e.target.value })}
          />
        )}
        {lugar && (
          <>
            {(
              [
                ["rua", "Rua"],
                ["bairro", "Bairro"],
              ] as const
            ).map(([nome, rotulo]) => (
              <Campo
                key={nome}
                rotulo={rotulo}
                erro={erros[nome]}
                autoComplete="off"
                readOnly={lugar[nome] !== ""}
                value={digitado[nome]}
                onChange={(e) => mudar({ [nome]: e.target.value })}
              />
            ))}
            <Campo
              rotulo="Cidade e estado"
              readOnly
              value={`${lugar.cidade} - ${lugar.estado}`}
            />
          </>
        )}
        <label className="flex min-h-11 items-center gap-3 font-medium">
          <input
            type="checkbox"
            className="size-6 accent-destaque"
            checked={digitado.aceitaEntrega}
            onChange={(e) => mudar({ aceitaEntrega: e.target.checked })}
          />
          Aceita entrega
        </label>
        {digitado.aceitaEntrega && (
          <Campo
            rotulo="Pedido mínimo para entrega"
            erro={erros.pedidoMinimo}
            ajuda="Deixe vazio se não tiver mínimo."
            inputMode="decimal"
            autoComplete="off"
            value={digitado.pedidoMinimo}
            onChange={(e) => mudar({ pedidoMinimo: e.target.value })}
            onBlur={(e) => {
              const centavos = textoParaCentavos(e.target.value);
              if (!centavos) return;
              const pedidoMinimo = centavosParaTexto(centavos);
              setDigitado((antes) => ({ ...antes, pedidoMinimo }));
            }}
          />
        )}
      </fieldset>

      {erroGeral && (
        <p role="alert" className="text-red-700">
          {erroGeral}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="botao" disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar"}
        </button>
        <p role="status" className="font-medium text-green-800">
          {salvou && "Dados salvos"}
        </p>
      </div>
    </form>
  );
}

type PropsCampo = InputHTMLAttributes<HTMLInputElement> & {
  rotulo: string;
  erro?: string;
  ajuda?: string;
  aviso?: string;
};

function Campo({ rotulo, erro, ajuda, aviso, ...resto }: PropsCampo) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {rotulo}
      </label>
      <input
        {...resto}
        id={id}
        className={`campo ${resto.readOnly ? "bg-stone-100" : ""}`}
        aria-invalid={Boolean(erro)}
        aria-describedby={`${id}-notas`}
      />
      <div id={`${id}-notas`} className="text-sm wrap-anywhere">
        {ajuda && <p className="text-stone-600">{ajuda}</p>}
        {aviso && <p className="font-medium text-amber-800">{aviso}</p>}
        {erro && <p className="text-red-700">{erro}</p>}
      </div>
    </div>
  );
}
