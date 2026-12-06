/**
 * Service worker da extensão: mantém a conexão com o servidor MCP local (WebSocket em 127.0.0.1,
 * com token de pareamento) e executa as tools pedidas por ele.
 */
import {
  CODIGO_TOKEN_INVALIDO, PORTA_PADRAO, type MensagemDaExtensao, type MensagemDoServidor, type Pedido, type Resposta,
} from "../shared/protocolo.ts";
import { definirEstado } from "./estado.ts";
import { EXECUTORES } from "./ferramentas.ts";

const INTERVALO_RECONEXAO_MS = 1000;

let socket: WebSocket | null = null;
let reconexao: ReturnType<typeof setTimeout> | undefined;

function enviar(ws: WebSocket, msg: MensagemDaExtensao): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function agendarReconexao(): void {
  clearTimeout(reconexao);
  reconexao = setTimeout(conectar, INTERVALO_RECONEXAO_MS);
}

async function conectar(): Promise<void> {
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
  const { porta, token } = await chrome.storage.local.get(["porta", "token"]);
  if (typeof token !== "string" || !token) {
    await definirEstado("nao-configurada"); // storage.onChanged reconecta quando o usuário salvar
    return;
  }
  const ws = new WebSocket(`ws://127.0.0.1:${typeof porta === "number" ? porta : PORTA_PADRAO}`);
  socket = ws;
  ws.onopen = () => enviar(ws, { tipo: "ola", token });
  ws.onmessage = (ev) => {
    let msg: MensagemDoServidor;
    try {
      msg = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (msg.tipo === "bem-vindo") void definirEstado("conectada");
    else if (msg.tipo === "ping") enviar(ws, { tipo: "pong" });
    else if (msg.tipo === "pedido") void executar(ws, msg);
  };
  ws.onclose = (ev) => {
    if (socket !== ws) return; // conexão antiga, já substituída por outra
    socket = null;
    void definirEstado(ev.code === CODIGO_TOKEN_INVALIDO ? "token-recusado" : "desconectada");
    agendarReconexao();
  };
  ws.onerror = () => {};
}

async function executar(ws: WebSocket, pedido: Pedido): Promise<void> {
  let resposta: Resposta;
  try {
    const executor = EXECUTORES[pedido.tool];
    if (!executor) throw new Error(`Tool desconhecida: ${pedido.tool}`);
    resposta = { tipo: "resposta", id: pedido.id, ok: true, ...(await executor(pedido.args)) };
  } catch (e) {
    resposta = { tipo: "resposta", id: pedido.id, ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
  enviar(ws, resposta);
}

chrome.storage.onChanged.addListener((mudancas, area) => {
  if (area !== "local" || !("porta" in mudancas || "token" in mudancas || "salvoEm" in mudancas)) return;
  const antigo = socket;
  socket = null;
  antigo?.close();
  void conectar();
});

// Se o service worker for reiniciado, o alarme o acorda e a conexão volta.
chrome.alarms.create("manter-conexao", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(() => void conectar());
chrome.runtime.onStartup.addListener(() => void conectar());
chrome.runtime.onInstalled.addListener(() => void conectar());
void conectar();
