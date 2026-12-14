// scroll numa aba oculta (em segundo plano): precisa rolar e responder logo.
// Usa o Edge sem o Playwright (ADR 0005): com o Playwright conectado, nenhuma página fica oculta.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import { dados, esperarConexao, iniciarServidor, servirPaginas, type Paginas, type Servidor } from "../_support/ambiente.ts";
import { iniciarEdgeSemPlaywright, type EdgeSemPlaywright } from "../_support/edge-sem-playwright.ts";

let paginas: Paginas;
let servidor: Servidor;
let edge: EdgeSemPlaywright;
beforeAll(async () => {
  paginas = await servirPaginas();
  // Tempo limite curto: com o bug, a tool espera o limite inteiro.
  servidor = await iniciarServidor({ env: { CUE_TIMEOUT_MS: "8000" } });
  edge = await iniciarEdgeSemPlaywright(servidor.porta, servidor.token);
  await esperarConexao(servidor);
});
afterAll(async () => {
  await servidor?.encerrar().catch(() => {});
  await edge?.encerrar().catch(() => {});
  await paginas?.encerrar();
});

describe("scroll em aba oculta", () => {
  it("rola a página de uma aba em segundo plano e responde sem esperar o tempo limite", async () => {
    covers("B13");
    const { id: oculta } = dados(await servidor.chamar("tab_create", { url: paginas.url("longa.html?b13") }));
    const p = await edge.pagina("longa.html?b13");
    // Outra aba passa a ser a ativa: a primeira fica em segundo plano.
    dados(await servidor.chamar("tab_create", { url: paginas.url("simples.html?b13-frente") }));
    await expect.poll(() => p.avaliar("document.visibilityState")).toBe("hidden");

    const inicio = Date.now();
    const r = await servidor.chamar("scroll", { aba: oculta, x: 400, y: 300, direcao: "baixo", quantidade: 5 });
    expect(r.isError, JSON.stringify(r.content)).toBeFalsy();
    expect(Date.now() - inicio).toBeLessThan(5000);
    expect(await p.avaliar<number>("scrollY")).toBeGreaterThan(0);

    const descida = await p.avaliar<number>("scrollY");
    dados(await servidor.chamar("scroll", { aba: oculta, x: 400, y: 300, direcao: "cima", quantidade: 2 }));
    expect(await p.avaliar<number>("scrollY")).toBeLessThan(descida);
  });
});
