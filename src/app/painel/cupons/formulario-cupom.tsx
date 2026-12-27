"use client";

import { unstable_rethrow } from "next/navigation";
import {
  useRef,
  useState,
  useTransition,
  type InputHTMLAttributes,
  type Ref,
  type SubmitEvent,
} from "react";
import { Janela } from "@/componentes/janela";
import {
  PUBLICOS,
  validarCupom,
  type Cupom,
  type DigitadoCupom,
  type ErrosCupom,
  type Publico,
  type TipoCupom,
} from "@/lib/cupons";
import { centavosParaTexto } from "@/lib/dinheiro";
import { BotoesFormulario, Campo } from "../cardapio/campo";
import { salvarCupom } from "../loja/acoes";
import { ERRO_SALVAR } from "../loja/mensagens";

const VAZIO: DigitadoCupom = {
  codigo: "",
  tipo: "porcentagem",
  desconto: "",
  validoAte: "",
  pedidoMinimo: "",
  limiteUsos: "",
  umaVez: false,
  publico: "todos",
};

function paraDigitar(cupom: Cupom): DigitadoCupom {
  const minimo = cupom.pedido_minimo_centavos;
  return {
    codigo: cupom.codigo,
    tipo: cupom.tipo,
    desconto:
      cupom.tipo === "valor" ? centavosParaTexto(cupom.desconto) : `${cupom.desconto}`,
    validoAte: cupom.valido_ate ?? "",
    pedidoMinimo: minimo > 0 ? centavosParaTexto(minimo) : "",
    limiteUsos: `${cupom.limite_usos ?? ""}`,
    umaVez: cupom.uma_vez_por_cliente,
    publico: cupom.publico,
  };
}

/** Sem cupom, cria; com cupom, edita. */
export function FormularioCupom({
  cupom,
  aoFechar,
}: {
  cupom: Cupom | null;
  aoFechar: () => void;
}) {
  const [digitado, setDigitado] = useState(cupom ? paraDigitar(cupom) : VAZIO);
  const [erros, setErros] = useState<ErrosCupom>({});
  const [erroGeral, setErroGeral] = useState("");
  const [salvando, iniciar] = useTransition();
  const campoData = useRef<HTMLInputElement>(null);

  function mudar(parte: Partial<DigitadoCupom>) {
    setDigitado((antes) => ({ ...antes, ...parte }));
  }

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErroGeral("");
    const validacao = validarCupom(digitado);
    const achados = validacao.ok ? {} : validacao.erros;
    // Data pela metade chega vazia: sem isto, o cupom ficaria sem validade.
    if (campoData.current?.validity.badInput) {
      achados.validoAte = "Digite uma data válida.";
    }
    setErros(achados);
    if (Object.keys(achados).length > 0) return;

    iniciar(async () => {
      try {
        const resposta = await salvarCupom(cupom?.id ?? null, digitado);
        if (resposta.ok) return aoFechar();
        setErros(resposta.erros);
        setErroGeral(resposta.geral ?? "");
      } catch (falha) {
        unstable_rethrow(falha);
        setErroGeral(ERRO_SALVAR);
      }
    });
  }

  const campo = (
    nome: Exclude<keyof DigitadoCupom, "tipo" | "umaVez" | "publico">,
    rotulo: string,
    extras: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> },
  ) => (
    <Campo rotulo={rotulo} erro={erros[nome]}>
      {(props) => (
        <input
          autoComplete="off"
          {...props}
          {...extras}
          value={digitado[nome]}
          onChange={(e) =>
            mudar({
              [nome]: nome === "codigo" ? e.target.value.toUpperCase() : e.target.value,
            })
          }
        />
      )}
    </Campo>
  );

  return (
    <Janela
      titulo={cupom ? "Editar cupom" : "Adicionar cupom"}
      travada={salvando}
      aoFechar={aoFechar}
    >
      <form noValidate onSubmit={enviar} className="flex flex-col gap-3">
        <fieldset disabled={salvando} className="grid min-w-0 gap-x-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            {campo("codigo", "Código", {
              autoFocus: true,
              autoCapitalize: "characters",
              spellCheck: false,
              maxLength: 20,
            })}
          </div>
          <Campo rotulo="Tipo de desconto" erro={erros.tipo}>
            {(props) => (
              <select
                {...props}
                value={digitado.tipo}
                onChange={(e) => mudar({ tipo: e.target.value as TipoCupom })}
              >
                <option value="porcentagem">Porcentagem</option>
                <option value="valor">Valor em reais</option>
              </select>
            )}
          </Campo>
          {campo("desconto", "Desconto", {
            inputMode: digitado.tipo === "valor" ? "decimal" : "numeric",
            placeholder: digitado.tipo === "valor" ? "5,00" : "10%",
          })}
          {campo("validoAte", "Válido até (opcional)", { type: "date", ref: campoData })}
          {campo("pedidoMinimo", "Pedido mínimo (opcional)", {
            inputMode: "decimal",
            placeholder: "30,00",
          })}
          {campo("limiteUsos", "Limite de usos (opcional)", { inputMode: "numeric" })}
          <label className="flex min-h-11 items-center gap-3 font-medium sm:mt-7 sm:self-start">
            <input
              type="checkbox"
              className="size-6 accent-destaque"
              checked={digitado.umaVez}
              onChange={(e) => mudar({ umaVez: e.target.checked })}
            />
            Uma vez por cliente
          </label>
          <div className="sm:col-span-2">
            <Campo rotulo="Quem pode usar" erro={erros.publico}>
              {(props) => (
                <select
                  {...props}
                  value={digitado.publico}
                  onChange={(e) => mudar({ publico: e.target.value as Publico })}
                >
                  {Object.entries(PUBLICOS).map(([publico, nome]) => (
                    <option key={publico} value={publico}>
                      {nome}
                    </option>
                  ))}
                </select>
              )}
            </Campo>
          </div>
        </fieldset>
        {erroGeral && (
          <p role="alert" className="text-red-700">
            {erroGeral}
          </p>
        )}
        <BotoesFormulario salvando={salvando} aoCancelar={aoFechar} />
      </form>
    </Janela>
  );
}
