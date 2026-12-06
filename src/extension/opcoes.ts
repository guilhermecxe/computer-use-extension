/** Tela de configuração (ícone e opções da extensão): porta, token e estado da conexão. */
import { PORTA_PADRAO } from "../shared/protocolo.ts";
import { ROTULO_ESTADO, type EstadoConexao } from "./estado.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const porta = $<HTMLInputElement>("porta");
const token = $<HTMLInputElement>("token");
const estado = $<HTMLDivElement>("estado");

function mostrarEstado(e: EstadoConexao | undefined): void {
  const valor = e ?? "nao-configurada";
  estado.dataset.estado = valor;
  estado.textContent = ROTULO_ESTADO[valor];
}

async function carregar(): Promise<void> {
  const salvo = await chrome.storage.local.get(["porta", "token"]);
  porta.value = String(typeof salvo.porta === "number" ? salvo.porta : PORTA_PADRAO);
  token.value = typeof salvo.token === "string" ? salvo.token : "";
  mostrarEstado((await chrome.storage.session.get("estadoConexao")).estadoConexao as EstadoConexao | undefined);
}

$<HTMLFormElement>("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const numero = Number(porta.value || PORTA_PADRAO);
  if (!Number.isInteger(numero) || numero < 1 || numero > 65535) {
    porta.setCustomValidity("Porta inválida (1 a 65535).");
    porta.reportValidity();
    return;
  }
  porta.setCustomValidity("");
  // salvoEm força a reconexão mesmo quando porta e token não mudaram.
  await chrome.storage.local.set({ porta: numero, token: token.value.trim(), salvoEm: Date.now() });
});

$<HTMLButtonElement>("mostrar").addEventListener("click", () => {
  token.type = token.type === "password" ? "text" : "password";
});

chrome.storage.onChanged.addListener((mudancas, area) => {
  if (area === "session" && mudancas.estadoConexao) mostrarEstado(mudancas.estadoConexao.newValue as EstadoConexao);
});

void carregar();
