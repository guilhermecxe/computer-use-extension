// Evals de navegação e espera.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import { dados, iniciarAmbiente, paginaCom, texto, type Ambiente } from "../_support/ambiente.ts";

let amb: Ambiente;
beforeAll(async () => { amb = await iniciarAmbiente(); });
afterAll(async () => { await amb?.encerrar(); });
beforeEach(async () => {
  dados(await amb.chamar("tab_create", { url: amb.paginas.url("simples.html?inicio") }));
});

describe("navigate", () => {
  it("carrega a URL e devolve URL final (após redirecionamento) e título", async () => {
    covers("B1");
    const r = dados(await amb.chamar("navigate", { url: amb.paginas.url("redireciona") }));
    expect(r.url).toMatch(/\/simples\.html$/);
    expect(r.titulo).toBe("Simples");
  });

  it("volta e avança no histórico", async () => {
    covers("B2");
    dados(await amb.chamar("navigate", { url: amb.paginas.url("simples.html?b2") }));
    dados(await amb.chamar("navigate", { url: amb.paginas.url("segunda.html?b2") }));
    const voltou = dados(await amb.chamar("navigate", { acao: "voltar" }));
    expect(voltou.url).toContain("simples.html?b2");
    const avancou = dados(await amb.chamar("navigate", { acao: "avancar" }));
    expect(avancou.url).toContain("segunda.html?b2");
  });

  it("recarrega a página", async () => {
    covers("B3");
    dados(await amb.chamar("navigate", { url: amb.paginas.url("simples.html?b3") }));
    const pagina = await paginaCom(amb.contexto, "simples.html?b3");
    await pagina.evaluate(() => { (window as any).marca = 1; });
    dados(await amb.chamar("navigate", { acao: "recarregar" }));
    expect(await pagina.evaluate(() => (window as any).marca)).toBeUndefined();
  });

  it("endereço inacessível gera erro com o motivo", async () => {
    covers("B4");
    const r = await amb.chamar("navigate", { url: "http://127.0.0.1:1/" });
    expect(r.isError).toBe(true);
    expect(texto(r).length).toBeGreaterThan(5);
  });

  it("nunca abre páginas internas nem lojas de extensões", async () => {
    covers("I1");
    dados(await amb.chamar("navigate", { url: amb.paginas.url("simples.html?i1") }));
    const proibidas = [
      "edge://settings",
      "chrome://settings",
      "about:config",
      "chrome-extension://abcdefghijklmnopabcdefghijklmnop/pagina.html",
      "https://chromewebstore.google.com/",
      "https://microsoftedge.microsoft.com/addons/Microsoft-Edge-Extensions-Home",
    ];
    for (const url of proibidas) {
      const r = await amb.chamar("navigate", { url });
      expect(r.isError, `${url} deveria ser recusada`).toBe(true);
    }
    const abas = dados(await amb.chamar("tabs_list")).abas as Array<{ url: string; alvo: boolean }>;
    expect(abas.find((a) => a.alvo)?.url).toContain("simples.html?i1");
  });
});

describe("wait_for", () => {
  it("termina quando o texto aparece; dá erro se não aparecer no prazo", async () => {
    covers("B5");
    dados(await amb.chamar("navigate", { url: amb.paginas.url("dinamica.html?b5") }));
    const r = dados(await amb.chamar("wait_for", { texto: "Carregado", timeoutMs: 5000 }));
    expect(r.esperouMs).toBeLessThan(5000);
    const falha = await amb.chamar("wait_for", { texto: "Isto nunca aparece", timeoutMs: 500 });
    expect(falha.isError).toBe(true);
  });

  it("termina quando o texto some", async () => {
    covers("B6");
    dados(await amb.chamar("navigate", { url: amb.paginas.url("dinamica.html?b6") }));
    dados(await amb.chamar("wait_for", { textoSumir: "Carregando...", timeoutMs: 5000 }));
    const pagina = await paginaCom(amb.contexto, "dinamica.html?b6");
    expect(await pagina.textContent("body")).not.toContain("Carregando...");
  });

  it("espera o número de segundos pedido", async () => {
    covers("B7");
    const inicio = Date.now();
    dados(await amb.chamar("wait_for", { segundos: 1 }));
    expect(Date.now() - inicio).toBeGreaterThanOrEqual(900);
  });
});
