// Evals das ações na página. A página interacao.html registra os eventos em window.eventos.
import type { Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import { dados, eventos, iniciarAmbiente, paginaCom, texto, type Ambiente } from "../_support/ambiente.ts";

let amb: Ambiente;
beforeAll(async () => { amb = await iniciarAmbiente(); });
afterAll(async () => { await amb?.encerrar(); });

/** Abre uma página numa aba nova do grupo e devolve a Page da Playwright correspondente. */
async function abrir(caminho: string): Promise<Page> {
  dados(await amb.chamar("tab_create", { url: amb.paginas.url(caminho) }));
  return paginaCom(amb.contexto, caminho);
}
const ref = async (consulta: string): Promise<string> =>
  dados(await amb.chamar("find", { consulta })).resultados[0].ref;
const tipos = async (p: Page, tipo: string) => (await eventos(p)).filter((e) => e.tipo === tipo);

describe("mouse", () => {
  it("click por ref clica no elemento", async () => {
    covers("B1");
    const p = await abrir("interacao.html?b1");
    dados(await amb.chamar("click", { ref: await ref("Botão principal") }));
    expect(await tipos(p, "click")).toEqual([expect.objectContaining({ alvo: "botao" })]);
  });

  it("click por coordenadas do screenshot acerta o elemento", async () => {
    covers("B2");
    const p = await abrir("interacao.html?b2");
    const { largura } = dados(await amb.chamar("screenshot"));
    const escala = largura / p.viewportSize()!.width;
    const caixa = (await p.locator("#botao").boundingBox())!;
    const x = Math.round((caixa.x + caixa.width / 2) * escala);
    const y = Math.round((caixa.y + caixa.height / 2) * escala);
    dados(await amb.chamar("click", { x, y }));
    expect(await tipos(p, "click")).toEqual([expect.objectContaining({ alvo: "botao" })]);
  });

  it("click com botão direito, do meio, duplo, triplo e modificadores", async () => {
    covers("B3");
    const p = await abrir("interacao.html?b3");
    const r = await ref("Botão principal");
    dados(await amb.chamar("click", { ref: r, botao: "direito" }));
    expect(await tipos(p, "contextmenu")).toHaveLength(1);
    dados(await amb.chamar("click", { ref: r, botao: "meio" }));
    expect((await tipos(p, "auxclick")).some((e) => e.botao === 1)).toBe(true);
    dados(await amb.chamar("click", { ref: r, cliques: 2 }));
    expect(await tipos(p, "dblclick")).toHaveLength(1);
    dados(await amb.chamar("click", { ref: r, cliques: 3 }));
    expect((await tipos(p, "click")).some((e) => e.detalhe === 3)).toBe(true);
    dados(await amb.chamar("click", { ref: r, modificadores: ["ctrl", "shift"] }));
    expect((await tipos(p, "click")).some((e) => e.ctrl && e.shift && !e.alt)).toBe(true);
  });

  it("hover faz a página reagir como a um mouse real", async () => {
    covers("B4");
    const p = await abrir("interacao.html?b4");
    dados(await amb.chamar("hover", { ref: await ref("Passe o mouse") }));
    expect(await tipos(p, "mouseenter")).toEqual([expect.objectContaining({ alvo: "alvo-hover" })]);
  });

  it("scroll rola a página no ponto indicado", async () => {
    covers("B7");
    const p = await abrir("longa.html?b7");
    dados(await amb.chamar("scroll", { x: 400, y: 300, direcao: "baixo", quantidade: 5 }));
    expect(await p.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const descida = await p.evaluate(() => window.scrollY);
    dados(await amb.chamar("scroll", { x: 400, y: 300, direcao: "cima", quantidade: 2 }));
    expect(await p.evaluate(() => window.scrollY)).toBeLessThan(descida);
  });

  it("scroll_to rola até o elemento ficar visível", async () => {
    covers("B8");
    const p = await abrir("longa.html?b8");
    dados(await amb.chamar("scroll_to", { ref: await ref("Fim da página") }));
    const caixa = (await p.locator("#fundo").boundingBox())!;
    expect(caixa.y).toBeGreaterThanOrEqual(0);
    expect(caixa.y + caixa.height).toBeLessThanOrEqual(p.viewportSize()!.height);
  });

  it("drag arrasta de um elemento até outro e a página reconhece", async () => {
    covers("B10");
    const p = await abrir("interacao.html?b10");
    dados(await amb.chamar("drag", { de: { ref: await ref("Origem") }, para: { ref: await ref("Destino") } }));
    expect(await tipos(p, "soltou")).toHaveLength(1);
  });
});

describe("teclado e formulários", () => {
  it("type digita no elemento da ref ou no que tem foco", async () => {
    covers("B5");
    const p = await abrir("interacao.html?b5");
    dados(await amb.chamar("type", { ref: await ref("Nome"), texto: "Olá mundo" }));
    expect(await p.inputValue("#nome")).toBe("Olá mundo");
    dados(await amb.chamar("type", { texto: " de novo" }));
    expect(await p.inputValue("#nome")).toBe("Olá mundo de novo");
  });

  it("press_key envia combinações e repete", async () => {
    covers("B6");
    const p = await abrir("interacao.html?b6");
    dados(await amb.chamar("type", { ref: await ref("Nome"), texto: "apagar isto" }));
    dados(await amb.chamar("press_key", { teclas: "ctrl+a" }));
    dados(await amb.chamar("press_key", { teclas: "Backspace" }));
    expect(await p.inputValue("#nome")).toBe("");
    dados(await amb.chamar("press_key", { teclas: "x", repetir: 3 }));
    expect(await p.inputValue("#nome")).toBe("xxx");
  });

  it("fill_form preenche texto, select e checkbox, e a página percebe", async () => {
    covers("B9");
    const p = await abrir("interacao.html?b9");
    dados(await amb.chamar("fill_form", {
      campos: [
        { ref: await ref("Nome"), valor: "Ana" },
        { ref: await ref("Cor"), valor: "azul" },
        { ref: await ref("Aceito os termos"), valor: true },
      ],
    }));
    expect(await p.inputValue("#nome")).toBe("Ana");
    expect(await p.inputValue("#cor")).toBe("azul");
    expect(await p.isChecked("#aceito")).toBe(true);
    const mudancas = (await tipos(p, "change")).map((e) => e.alvo);
    expect(mudancas).toEqual(expect.arrayContaining(["cor", "aceito"]));
    expect((await tipos(p, "input")).length).toBeGreaterThan(0);
  });
});

describe("refs e confiabilidade", () => {
  it("ref antiga gera erro pedindo novo snapshot", async () => {
    covers("B11");
    await abrir("interacao.html?b11");
    const antiga = await ref("Botão principal");
    dados(await amb.chamar("navigate", { url: amb.paginas.url("segunda.html?b11") }));
    const r = await amb.chamar("click", { ref: antiga });
    expect(r.isError).toBe(true);
    expect(texto(r)).toMatch(/snapshot/i);
  });

  it("toda entrada gerada chega como entrada confiável do usuário", async () => {
    covers("I1");
    const p = await abrir("interacao.html?i1");
    dados(await amb.chamar("click", { ref: await ref("Botão principal") }));
    dados(await amb.chamar("hover", { ref: await ref("Passe o mouse") }));
    dados(await amb.chamar("type", { ref: await ref("Nome"), texto: "ab" }));
    dados(await amb.chamar("press_key", { teclas: "Enter" }));
    dados(await amb.chamar("drag", { de: { ref: await ref("Origem") }, para: { ref: await ref("Destino") } }));
    const todos = await eventos(p);
    expect(new Set(todos.map((e) => e.tipo))).toEqual(
      new Set(["click", "mouseenter", "input", "keydown", "pegou", "soltou"]),
    );
    expect(todos.filter((e) => !e.confiavel)).toEqual([]);
  });
});
