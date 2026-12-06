/**
 * Ambiente dos evals: monta o caminho real cliente MCP → servidor → extensão → navegador.
 * Usa só a interface pública descrita em spec/conexao.md (build em dist/, variáveis CUE_*,
 * configuração da extensão em chrome.storage.local) e a ADR 0003 (Edge instalado + CDP).
 */
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { chromium, type BrowserContext, type Page, type Worker } from "playwright";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as criarServidorHttp } from "node:http";
import { createServer as criarServidorTcp } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const RAIZ = path.resolve(import.meta.dirname, "..", "..");
export const SERVIDOR = path.join(RAIZ, "dist", "server", "main.js");
export const EXTENSAO = path.join(RAIZ, "dist", "extension");
const PAGINAS = path.join(import.meta.dirname, "paginas");

export type Bloco = { type: string; text?: string; data?: string; mimeType?: string };
export type Resultado = { content: Bloco[]; structuredContent?: any; isError?: boolean };

// ── utilidades ────────────────────────────────────────────────────────────────

export function novoToken(): string {
  return randomBytes(16).toString("hex");
}

export async function portaLivre(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = criarServidorTcp();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const endereco = s.address();
      const porta = typeof endereco === "object" && endereco ? endereco.port : 0;
      s.close(() => resolve(porta));
    });
  });
}

export async function esperar<T>(
  tentativa: () => Promise<T | undefined | false>,
  timeoutMs: number,
  descricao: string,
): Promise<T> {
  const fim = Date.now() + timeoutMs;
  let ultimoErro: unknown;
  while (Date.now() < fim) {
    try {
      const v = await tentativa();
      if (v) return v;
    } catch (e) {
      ultimoErro = e;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Tempo esgotado esperando: ${descricao}${ultimoErro ? ` (último erro: ${ultimoErro})` : ""}`);
}

/** Texto de todos os blocos de texto do resultado. */
export function texto(r: Resultado): string {
  return r.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n");
}

/** structuredContent de um resultado que precisa ter dado certo. */
export function dados<T = any>(r: Resultado): T {
  if (r.isError) throw new Error(`A tool respondeu com erro: ${texto(r)}`);
  return r.structuredContent as T;
}

/** Primeiro bloco de imagem do resultado. */
export function imagem(r: Resultado): { data: string; mimeType: string } {
  if (r.isError) throw new Error(`A tool respondeu com erro: ${texto(r)}`);
  const b = r.content.find((c) => c.type === "image");
  if (!b?.data || !b.mimeType) throw new Error("O resultado não tem bloco de imagem.");
  return { data: b.data, mimeType: b.mimeType };
}

// ── páginas de teste ──────────────────────────────────────────────────────────

export interface Paginas {
  url(caminho: string): string;
  encerrar(): Promise<void>;
}

/** Servidor HTTP local com as páginas de evals/_support/paginas e algumas rotas especiais. */
export async function servirPaginas(): Promise<Paginas> {
  const servidor = criarServidorHttp((req, res) => {
    const caminho = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
    if (caminho === "/redireciona") {
      res.writeHead(302, { Location: "/simples.html" }).end();
      return;
    }
    if (caminho === "/api/dados") {
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ valor: 42 }));
      return;
    }
    const arquivo = path.join(PAGINAS, path.normalize(caminho).replace(/^([/\\])+/, ""));
    if (!arquivo.startsWith(PAGINAS) || !existsSync(arquivo)) {
      res.writeHead(404).end("não encontrado");
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(readFileSync(arquivo));
  });
  const porta = await portaLivre();
  await new Promise<void>((r) => servidor.listen(porta, "127.0.0.1", r));
  return {
    url: (c) => `http://127.0.0.1:${porta}/${c.replace(/^\//, "")}`,
    encerrar: () => new Promise((r) => servidor.close(() => r())),
  };
}

// ── servidor MCP ──────────────────────────────────────────────────────────────

export interface Servidor {
  cliente: Client;
  porta: number;
  token: string;
  chamar(nome: string, args?: Record<string, unknown>): Promise<Resultado>;
  encerrar(): Promise<void>;
}

function ambienteDoProcesso(extra: Record<string, string | undefined>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !k.startsWith("CUE_")) env[k] = v;
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) env[k] = v;
  return env;
}

export async function iniciarServidor(opcoes: {
  porta?: number;
  token?: string;
  env?: Record<string, string>;
} = {}): Promise<Servidor> {
  if (!existsSync(SERVIDOR)) throw new Error(`Servidor não encontrado em ${SERVIDOR}. Rode "npm run build".`);
  const porta = opcoes.porta ?? (await portaLivre());
  const token = opcoes.token ?? novoToken();
  const transporte = new StdioClientTransport({
    command: process.execPath,
    args: [SERVIDOR],
    env: ambienteDoProcesso({ CUE_PORTA: String(porta), CUE_TOKEN: token, ...opcoes.env }),
    stderr: "pipe",
  });
  const cliente = new Client({ name: "evals", version: "0.0.0" });
  await cliente.connect(transporte);
  return {
    cliente,
    porta,
    token,
    chamar: async (nome, args = {}) => (await cliente.callTool({ name: nome, arguments: args })) as Resultado,
    encerrar: () => cliente.close(),
  };
}

/** Roda o servidor sem cliente MCP e espera ele terminar (para verificar falhas de inicialização). */
export async function executarServidorSemCliente(
  env: Record<string, string | undefined>,
  timeoutMs = 5000,
): Promise<{ codigo: number | null; stderr: string; terminou: boolean }> {
  if (!existsSync(SERVIDOR)) throw new Error(`Servidor não encontrado em ${SERVIDOR}. Rode "npm run build".`);
  const filho = spawn(process.execPath, [SERVIDOR], { env: ambienteDoProcesso(env), stdio: ["pipe", "pipe", "pipe"] });
  let stderr = "";
  filho.stderr.on("data", (d) => (stderr += String(d)));
  return new Promise((resolve) => {
    const limite = setTimeout(() => {
      filho.kill();
      resolve({ codigo: null, stderr, terminou: false });
    }, timeoutMs);
    filho.on("exit", (codigo) => {
      clearTimeout(limite);
      resolve({ codigo, stderr, terminou: true });
    });
  });
}

// ── navegador com a extensão ──────────────────────────────────────────────────

export interface Navegador {
  contexto: BrowserContext;
  /** Service worker da extensão, para inspecionar o estado do navegador (ex.: grupos de abas). */
  extensao: Worker;
  /** Id da extensão (para abrir páginas dela, ex.: chrome-extension://<id>/opcoes.html). */
  idExtensao: string;
  encerrar(): Promise<void>;
}

/** Sem `porta` e `token`, a extensão fica sem configuração (como recém-instalada). */
export async function iniciarNavegador(porta?: number, token?: string): Promise<Navegador> {
  if (!existsSync(path.join(EXTENSAO, "manifest.json")))
    throw new Error(`Extensão não encontrada em ${EXTENSAO}. Rode "npm run build".`);
  // ADR 0003: Edge instalado + Extensions.loadUnpacked pelo CDP (nenhum navegador é baixado).
  const perfil = mkdtempSync(path.join(tmpdir(), "cue-perfil-"));
  const contexto = await chromium.launchPersistentContext(perfil, {
    channel: "msedge",
    headless: true,
    viewport: { width: 1280, height: 720 },
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging", "--no-first-run"],
  });
  const navegador = contexto.browser();
  if (!navegador) throw new Error("Sem acesso ao navegador para carregar a extensão.");
  const cdp = await navegador.newBrowserCDPSession();
  const { id } = (await cdp.send("Extensions.loadUnpacked" as any, { path: EXTENSAO })) as { id: string };
  const doServiceWorker = () => contexto.serviceWorkers().find((w) => w.url().startsWith(`chrome-extension://${id}/`));
  const extensao = await esperar(async () => doServiceWorker(), 15_000, "service worker da extensão iniciar");
  if (porta !== undefined && token !== undefined)
    await extensao.evaluate((cfg) => chrome.storage.local.set(cfg), { porta, token });
  return {
    contexto,
    extensao,
    idExtensao: id,
    encerrar: async () => {
      await contexto.close();
      rmSync(perfil, { recursive: true, force: true });
    },
  };
}

/** Página (vista pela Playwright) cuja URL contém o trecho dado. */
export async function paginaCom(contexto: BrowserContext, trechoUrl: string, timeoutMs = 10_000): Promise<Page> {
  return esperar(async () => contexto.pages().find((p) => p.url().includes(trechoUrl)), timeoutMs, `aba com ${trechoUrl}`);
}

/** Id (chrome.tabs) da aba cuja URL contém o trecho dado. */
export async function idDaAba(nav: Navegador, trechoUrl: string): Promise<number> {
  return esperar(
    () => nav.extensao.evaluate(async (t) => (await chrome.tabs.query({})).find((a) => a.url?.includes(t))?.id, trechoUrl),
    10_000,
    `id da aba com ${trechoUrl}`,
  );
}

// ── ambiente completo ─────────────────────────────────────────────────────────

export interface Ambiente extends Servidor, Navegador {
  paginas: Paginas;
  servidor: Servidor;
  navegador: Navegador;
}

/** Espera a extensão conectar: tabs_list deixa de responder com erro. */
export async function esperarConexao(s: Servidor, timeoutMs = 15_000): Promise<void> {
  await esperar(async () => !(await s.chamar("tabs_list")).isError, timeoutMs, "extensão conectar ao servidor");
}

export async function iniciarAmbiente(opcoes: { env?: Record<string, string> } = {}): Promise<Ambiente> {
  const paginas = await servirPaginas();
  const servidor = await iniciarServidor({ env: opcoes.env });
  const navegador = await iniciarNavegador(servidor.porta, servidor.token);
  await esperarConexao(servidor);
  return {
    ...servidor,
    ...navegador,
    paginas,
    servidor,
    navegador,
    encerrar: async () => {
      await servidor.encerrar().catch(() => {});
      await navegador.encerrar().catch(() => {});
      await paginas.encerrar();
    },
  };
}

/** Eventos registrados pela página interacao.html. */
export async function eventos(pagina: Page): Promise<any[]> {
  return pagina.evaluate(() => (window as any).eventos ?? []);
}
