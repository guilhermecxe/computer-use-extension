// wait_for por elemento (nome de acessibilidade ou papel), além de texto visível.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import { dados, iniciarAmbiente, type Ambiente } from "../_support/ambiente.ts";

let amb: Ambiente;
beforeAll(async () => { amb = await iniciarAmbiente(); });
afterAll(async () => { await amb?.encerrar(); });

describe("wait_for por elemento", () => {
  it("termina quando aparece um elemento com o nome de acessibilidade, mesmo sem texto visível", async () => {
    covers("B8");
    dados(await amb.chamar("tab_create", { url: amb.paginas.url("status.html?b8") }));
    // O rótulo não é texto visível: esperar por texto não acharia.
    const porTexto = await amb.chamar("wait_for", { texto: "concluído com sucesso", timeoutMs: 2000 });
    expect(porTexto.isError).toBe(true);

    dados(await amb.chamar("tab_create", { url: amb.paginas.url("status.html?b8-elemento") }));
    const r = dados(await amb.chamar("wait_for", { elemento: "concluído com sucesso", timeoutMs: 5000 }));
    expect(r.esperouMs).toBeLessThan(5000);
    expect(r.ref).toBeTruthy();
    const { html } = dados(await amb.chamar("get_html", { ref: r.ref }));
    expect(html).toContain('aria-label="concluído com sucesso"');
  });

  it("aceita papel como consulta e dá erro se nada aparecer no prazo", async () => {
    covers("B8");
    dados(await amb.chamar("tab_create", { url: amb.paginas.url("status.html?b8-papel") }));
    const r = dados(await amb.chamar("wait_for", { elemento: "img", timeoutMs: 5000 }));
    expect(r.ref).toBeTruthy();
    const falha = await amb.chamar("wait_for", { elemento: "Isto não existe", timeoutMs: 500 });
    expect(falha.isError).toBe(true);
  });

  it("elementoSumir termina quando nenhum elemento combina mais", async () => {
    covers("B9");
    dados(await amb.chamar("tab_create", { url: amb.paginas.url("status.html?b9") }));
    const r = dados(await amb.chamar("wait_for", { elementoSumir: "Em andamento", timeoutMs: 5000 }));
    expect(r.esperouMs).toBeGreaterThan(300);
    const restantes = dados(await amb.chamar("find", { consulta: "Em andamento" })).resultados;
    expect(restantes).toEqual([]);
  });
});
