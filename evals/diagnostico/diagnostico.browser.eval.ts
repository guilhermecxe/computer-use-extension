// Evals de console, rede e execução de JavaScript.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import { dados, esperar, iniciarAmbiente, texto, type Ambiente } from "../_support/ambiente.ts";

let amb: Ambiente;
beforeAll(async () => {
  amb = await iniciarAmbiente();
  dados(await amb.chamar("tab_create", { url: amb.paginas.url("console.html") }));
});
afterAll(async () => { await amb?.encerrar(); });

type Mensagem = { nivel: string; texto: string };
type Requisicao = { id: string; url: string; metodo: string; status: number };

describe("console", () => {
  it("devolve as mensagens com nível e texto, filtráveis por nível e padrão", async () => {
    covers("B1");
    const todas: Mensagem[] = await esperar(async () => {
      const m: Mensagem[] = dados(await amb.chamar("console_messages")).mensagens;
      return m.length >= 3 && m;
    }, 5000, "mensagens de console");
    expect(todas).toEqual(expect.arrayContaining([
      { nivel: "log", texto: "ola console" },
      { nivel: "warn", texto: "aviso teste" },
      { nivel: "error", texto: "erro teste" },
    ]));
    const erros: Mensagem[] = dados(await amb.chamar("console_messages", { nivel: "error" })).mensagens;
    expect(erros.length).toBeGreaterThan(0);
    expect(erros.every((m) => m.nivel === "error")).toBe(true);
    const avisos: Mensagem[] = dados(await amb.chamar("console_messages", { padrao: "aviso" })).mensagens;
    expect(avisos.map((m) => m.texto)).toEqual(["aviso teste"]);
  });
});

describe("rede", () => {
  it("lista as requisições com id, URL, método e status, filtráveis por URL", async () => {
    covers("B2");
    const lista: Requisicao[] = await esperar(async () => {
      const r: Requisicao[] = dados(await amb.chamar("network_requests", { padraoUrl: "api/dados" })).requisicoes;
      return r.length > 0 && r;
    }, 5000, "requisição a /api/dados");
    expect(lista.every((r) => r.url.includes("api/dados"))).toBe(true);
    expect(lista[0]).toMatchObject({ metodo: "GET", status: 200 });
    expect(lista[0]!.id).toBeTruthy();
    const todas: Requisicao[] = dados(await amb.chamar("network_requests")).requisicoes;
    expect(todas.some((r) => r.url.includes("console.html"))).toBe(true);
  });

  it("devolve o corpo da resposta de uma requisição", async () => {
    covers("B3");
    const [req] = dados(await amb.chamar("network_requests", { padraoUrl: "api/dados" })).requisicoes;
    const { corpo, tipo } = dados(await amb.chamar("network_requests", { id: req.id }));
    expect(JSON.parse(corpo)).toEqual({ valor: 42 });
    expect(tipo).toContain("application/json");
  });
});

describe("evaluate_js", () => {
  it("executa o código e devolve o resultado em JSON, aguardando promessas", async () => {
    covers("B4");
    expect(dados(await amb.chamar("evaluate_js", { codigo: "document.title" })).resultado).toBe("Console");
    expect(dados(await amb.chamar("evaluate_js", { codigo: "Promise.resolve({ a: 1, b: [2, 3] })" })).resultado)
      .toEqual({ a: 1, b: [2, 3] });
  });

  it("exceção no código vira erro com a mensagem", async () => {
    covers("B5");
    const r = await amb.chamar("evaluate_js", { codigo: "throw new Error('falhou aqui')" });
    expect(r.isError).toBe(true);
    expect(texto(r)).toContain("falhou aqui");
  });
});
