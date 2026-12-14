/**
 * Edge instalado aberto como processo próprio, sem o Playwright (ADR 0005).
 * O Playwright liga a emulação de foco em toda página a que se conecta, e com ela nenhuma página
 * fica oculta. Aqui o navegador é controlado por CDP puro, para os evals que precisam de aba oculta.
 * A extensão é carregada e configurada como na ADR 0003 (Extensions.loadUnpacked + chrome.storage.local).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { esperar, EXTENSAO, portaLivre } from "./ambiente.ts";

const CANDIDATOS = [
  process.env.CUE_EDGE,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/opt/microsoft/msedge/msedge",
  "/usr/bin/microsoft-edge",
  "/usr/bin/microsoft-edge-stable",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
];

function executavelDoEdge(): string {
  const achado = CANDIDATOS.find((c): c is string => !!c && existsSync(c));
  if (!achado) throw new Error("Edge não encontrado. Instale o Microsoft Edge ou aponte CUE_EDGE para o executável.");
  return achado;
}

/** Cliente CDP mínimo sobre WebSocket, com sessões planas (flatten). */
class Cdp {
  private n = 0;
  private pendentes = new Map<number, { ok: (v: any) => void; erro: (e: Error) => void }>();
  private constructor(private ws: WebSocket) {
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      const p = m.id !== undefined ? this.pendentes.get(m.id) : undefined;
      if (!p) return;
      this.pendentes.delete(m.id);
      if (m.error) p.erro(new Error(`${m.error.message} (${m.error.code})`));
      else p.ok(m.result);
    };
  }
  static async conectar(url: string): Promise<Cdp> {
    const ws = new WebSocket(url);
    await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = () => erro(new Error(`CDP: falha ao conectar em ${url}`)); });
    return new Cdp(ws);
  }
  enviar(method: string, params: object = {}, sessionId?: string): Promise<any> {
    const id = ++this.n;
    return new Promise((ok, erro) => {
      this.pendentes.set(id, { ok, erro });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  fechar(): void { this.ws.close(); }
}

export interface PaginaCdp {
  avaliar<T = unknown>(expressao: string): Promise<T>;
}

export interface EdgeSemPlaywright {
  /** Página (aba) cuja URL contém o trecho, para ler seu estado com Runtime.evaluate. */
  pagina(trechoUrl: string): Promise<PaginaCdp>;
  encerrar(): Promise<void>;
}

/** Abre o Edge headless com a extensão configurada para a porta e o token dados. */
export async function iniciarEdgeSemPlaywright(porta: number, token: string): Promise<EdgeSemPlaywright> {
  if (!existsSync(path.join(EXTENSAO, "manifest.json")))
    throw new Error(`Extensão não encontrada em ${EXTENSAO}. Rode "npm run build".`);
  const perfil = mkdtempSync(path.join(tmpdir(), "cue-edge-"));
  const portaCdp = await portaLivre();
  const processo: ChildProcess = spawn(executavelDoEdge(), [
    `--remote-debugging-port=${portaCdp}`,
    `--user-data-dir=${perfil}`,
    "--headless=new",
    "--no-first-run",
    "--no-default-browser-check",
    "--enable-unsafe-extension-debugging",
    "--window-size=1280,720",
    // Como o Playwright faz por padrão: em runners Linux (Ubuntu 24.04) o sandbox não sobe.
    "--no-sandbox",
    "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let saidaDeErro = "";
  processo.stderr?.on("data", (d) => { saidaDeErro = (saidaDeErro + String(d)).slice(-2000); });
  let saiu: number | null | undefined;
  processo.on("exit", (codigo) => { saiu = codigo; });

  const versao = await esperar(async () => {
    if (saiu !== undefined) throw new Error(`Edge terminou (código ${saiu}).`);
    const r = await fetch(`http://127.0.0.1:${portaCdp}/json/version`);
    return r.ok ? ((await r.json()) as { webSocketDebuggerUrl: string }) : undefined;
  }, 20_000, "Edge abrir a porta de depuração").catch((e) => {
    processo.kill();
    throw new Error(`${e.message}\nSaída de erro do Edge (final):\n${saidaDeErro || "(vazia)"}`);
  });
  const cdp = await Cdp.conectar(versao.webSocketDebuggerUrl);

  const { id } = await cdp.enviar("Extensions.loadUnpacked", { path: EXTENSAO });
  const sw = await esperar(async () => {
    const { targetInfos } = await cdp.enviar("Target.getTargets");
    return (targetInfos as any[]).find((t) => t.type === "service_worker" && t.url.startsWith(`chrome-extension://${id}/`));
  }, 15_000, "service worker da extensão iniciar");
  const { sessionId: sessaoSw } = await cdp.enviar("Target.attachToTarget", { targetId: sw.targetId, flatten: true });
  await cdp.enviar("Runtime.runIfWaitingForDebugger", {}, sessaoSw).catch(() => {});
  // O contexto do service worker pode ainda não ter as APIs da extensão logo após a conexão.
  await esperar(async () => {
    const r = await cdp.enviar("Runtime.evaluate", {
      expression: `chrome.storage.local.set(${JSON.stringify({ porta, token })}).then(() => true)`,
      awaitPromise: true,
      returnByValue: true,
    }, sessaoSw);
    return r.result?.value === true;
  }, 15_000, "configurar a extensão");

  return {
    async pagina(trechoUrl) {
      const alvo = await esperar(async () => {
        const { targetInfos } = await cdp.enviar("Target.getTargets");
        return (targetInfos as any[]).find((t) => t.type === "page" && t.url.includes(trechoUrl));
      }, 10_000, `aba com "${trechoUrl}"`);
      const { sessionId } = await cdp.enviar("Target.attachToTarget", { targetId: alvo.targetId, flatten: true });
      return {
        async avaliar(expressao) {
          const r = await cdp.enviar("Runtime.evaluate", { expression: expressao, returnByValue: true }, sessionId);
          return r.result.value;
        },
      };
    },
    async encerrar() {
      cdp.fechar();
      processo.kill();
      await new Promise((r) => setTimeout(r, 500));
      rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}
