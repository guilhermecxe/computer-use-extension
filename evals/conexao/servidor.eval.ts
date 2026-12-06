// Evals do servidor MCP que não precisam de navegador (rodam também com PHOENIX_FAST=1).
import { connect } from "node:net";
import { networkInterfaces } from "node:os";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import { esperar, executarServidorSemCliente, iniciarServidor, texto, type Servidor } from "../_support/ambiente.ts";

const TOOLS_DO_MVP = [
  "tabs_list", "tab_create", "tab_select", "tab_close",
  "navigate", "wait_for",
  "screenshot", "zoom", "snapshot", "find", "get_text", "get_html",
  "click", "hover", "type", "press_key", "scroll", "scroll_to", "fill_form", "drag",
  "console_messages", "network_requests", "evaluate_js",
];

function tentarConectar(host: string, porta: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = connect({ host, port: porta, timeout: 1500 });
    s.once("connect", () => { s.destroy(); resolve(true); });
    s.once("error", () => resolve(false));
    s.once("timeout", () => { s.destroy(); resolve(false); });
  });
}

describe("servidor MCP sem extensão", () => {
  let servidor: Servidor;
  beforeAll(async () => { servidor = await iniciarServidor(); });
  afterAll(async () => { await servidor?.encerrar(); });

  it("anuncia todas as tools do MVP, com descrição e esquema", async () => {
    covers("B1");
    const { tools } = await servidor.cliente.listTools();
    const nomes = tools.map((t) => t.name);
    for (const nome of TOOLS_DO_MVP) expect(nomes).toContain(nome);
    for (const t of tools) {
      expect(t.description?.length ?? 0).toBeGreaterThan(10);
      expect(t.inputSchema.type).toBe("object");
    }
  });

  it("sem extensão conectada, responde com erro em vez de esperar", async () => {
    covers("B3");
    const inicio = Date.now();
    const r = await servidor.chamar("tabs_list");
    expect(r.isError).toBe(true);
    expect(texto(r)).toMatch(/extens[aã]o/i);
    expect(texto(r)).toMatch(/conectad/i);
    expect(Date.now() - inicio).toBeLessThan(3000);
  });

  it("argumentos inválidos geram erro na chamada e o servidor continua funcionando", async () => {
    covers("B7");
    const r = await servidor.chamar("navigate", { url: 123, acao: "pular" });
    expect(r.isError).toBe(true);
    expect(texto(r).length).toBeGreaterThan(0);
    const { tools } = await servidor.cliente.listTools();
    expect(tools.length).toBeGreaterThanOrEqual(TOOLS_DO_MVP.length);
  });

  it("o canal da extensão só aceita conexões por 127.0.0.1", async () => {
    covers("I1");
    await esperar(() => tentarConectar("127.0.0.1", servidor.porta), 5000, "canal da extensão abrir em 127.0.0.1");
    const externos = Object.values(networkInterfaces())
      .flat()
      .filter((i) => i && !i.internal && i.family === "IPv4")
      .map((i) => i!.address);
    for (const ip of externos) expect(await tentarConectar(ip, servidor.porta), `porta aberta em ${ip}`).toBe(false);
  });
});

describe("inicialização", () => {
  it("sem CUE_TOKEN, o servidor não inicia e diz o motivo", async () => {
    covers("B6");
    const r = await executarServidorSemCliente({ CUE_TOKEN: undefined, CUE_PORTA: "0" });
    expect(r.terminou).toBe(true);
    expect(r.codigo).not.toBe(0);
    expect(r.stderr).toMatch(/CUE_TOKEN/);
  });
});
