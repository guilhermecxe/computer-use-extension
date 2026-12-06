/** Sessões do chrome.debugger (CDP) por aba, com o estado coletado de cada uma. */

export interface MensagemConsole { nivel: string; texto: string }
export interface Requisicao { id: string; url: string; metodo: string; status?: number; tipo?: string }

export interface EstadoAba {
  console: MensagemConsole[];
  rede: Map<string, Requisicao>;
  /** ref → backendNodeId; limpo quando o documento principal muda. */
  refs: Map<string, number>;
}

const LIMITE_CONSOLE = 1000;
const LIMITE_REDE = 1000;
const estados = new Map<number, EstadoAba>();
const anexando = new Map<number, Promise<EstadoAba>>();

const NIVEL: Record<string, string> = { warning: "warn", log: "log", info: "info", error: "error", debug: "debug" };

function textoDoArgumento(a: any): string {
  if (a.value !== undefined) return typeof a.value === "string" ? a.value : JSON.stringify(a.value);
  return a.description ?? a.unserializableValue ?? "";
}

chrome.debugger.onEvent.addListener((origem, metodo, params: any) => {
  const estado = origem.tabId !== undefined ? estados.get(origem.tabId) : undefined;
  if (!estado) return;
  switch (metodo) {
    case "Runtime.consoleAPICalled":
      estado.console.push({ nivel: NIVEL[params.type] ?? "log", texto: (params.args ?? []).map(textoDoArgumento).join(" ") });
      if (estado.console.length > LIMITE_CONSOLE) estado.console.shift();
      break;
    case "Runtime.exceptionThrown":
      estado.console.push({ nivel: "error", texto: params.exceptionDetails?.exception?.description ?? params.exceptionDetails?.text ?? "exceção" });
      break;
    case "Network.requestWillBeSent":
      estado.rede.set(params.requestId, { id: params.requestId, url: params.request.url, metodo: params.request.method });
      if (estado.rede.size > LIMITE_REDE) estado.rede.delete(estado.rede.keys().next().value!);
      break;
    case "Network.responseReceived": {
      const r = estado.rede.get(params.requestId);
      if (r) {
        r.status = params.response.status;
        r.tipo = params.response.mimeType;
      }
      break;
    }
    case "Page.frameNavigated":
      if (!params.frame.parentId) estado.refs.clear();
      break;
  }
});

chrome.debugger.onDetach.addListener((origem) => {
  if (origem.tabId !== undefined) estados.delete(origem.tabId);
});

chrome.tabs.onRemoved.addListener((tabId) => estados.delete(tabId));

/** Anexa o debugger à aba (uma vez) e liga os domínios usados pelas tools. */
export function anexar(tabId: number): Promise<EstadoAba> {
  const pronto = estados.get(tabId);
  if (pronto) return Promise.resolve(pronto);
  let emAndamento = anexando.get(tabId);
  if (!emAndamento) {
    emAndamento = (async () => {
      try {
        await chrome.debugger.attach({ tabId }, "1.3");
      } catch (e: any) {
        // Sessão que sobrou de uma vida anterior do service worker: solta e anexa de novo.
        if (!String(e?.message ?? e).includes("already attached")) throw e;
        await chrome.debugger.detach({ tabId }).catch(() => {});
        await chrome.debugger.attach({ tabId }, "1.3");
      }
      const estado: EstadoAba = { console: [], rede: new Map(), refs: new Map() };
      estados.set(tabId, estado);
      for (const dominio of ["Page", "Runtime", "Network", "DOM", "Accessibility"])
        await enviar(tabId, `${dominio}.enable`);
      return estado;
    })().finally(() => anexando.delete(tabId));
    anexando.set(tabId, emAndamento);
  }
  return emAndamento;
}

export function estadoDa(tabId: number): EstadoAba {
  const e = estados.get(tabId);
  if (!e) throw new Error(`A aba ${tabId} não está sendo controlada.`);
  return e;
}

export async function enviar<T = any>(tabId: number, metodo: string, params?: object): Promise<T> {
  return (await chrome.debugger.sendCommand({ tabId }, metodo, params)) as T;
}

/** Avalia uma expressão na página e devolve o valor (lança com a mensagem da exceção, se houver). */
export async function avaliar<T = any>(tabId: number, expressao: string, aguardarPromessa = false): Promise<T> {
  const r = await enviar(tabId, "Runtime.evaluate", {
    expression: expressao,
    returnByValue: true,
    awaitPromise: aguardarPromessa,
  });
  if (r.exceptionDetails) {
    const d = r.exceptionDetails;
    throw new Error(d.exception?.description ?? d.exception?.value ?? d.text ?? "Erro ao executar o código.");
  }
  return r.result?.value as T;
}

export const esperarMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
