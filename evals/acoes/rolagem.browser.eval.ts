// Ações por ref não rolam a página quando o elemento já está visível (ex.: menus que fecham ao rolar).
import type { Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import { dados, iniciarAmbiente, paginaCom, type Ambiente } from "../_support/ambiente.ts";

let amb: Ambiente;
beforeAll(async () => { amb = await iniciarAmbiente(); });
afterAll(async () => { await amb?.encerrar(); });

async function abrir(caminho: string): Promise<Page> {
  dados(await amb.chamar("tab_create", { url: amb.paginas.url(caminho) }));
  return paginaCom(amb.contexto, caminho);
}
const ref = async (consulta: string): Promise<string> =>
  dados(await amb.chamar("find", { consulta })).resultados[0].ref;
const rolagem = (p: Page) => p.evaluate(() => window.scrollY);

describe("rolagem nas ações por ref", () => {
  it("item visível de um menu suspenso recebe o clique sem a página rolar", async () => {
    covers("B12");
    const p = await abrir("menu.html?b12-clique");
    await p.click("#abrir"); // abre o menu; o botão já está visível, nada rola
    expect(await p.isVisible("#privada")).toBe(true);
    expect(await rolagem(p)).toBe(0);

    dados(await amb.chamar("click", { ref: await ref("Privada") }));
    expect(await p.evaluate(() => (window as any).escolha)).toBe("privada");
    expect(await rolagem(p)).toBe(0);
  });

  it("hover e type por ref em elementos visíveis não rolam a página", async () => {
    covers("B12");
    const p = await abrir("menu.html?b12-outros");
    await p.click("#abrir");
    dados(await amb.chamar("hover", { ref: await ref("Pública") }));
    expect(await p.isVisible("#menu")).toBe(true);
    dados(await amb.chamar("type", { ref: await ref("Campo visível"), texto: "oi" }));
    expect(await p.inputValue("#campo")).toBe("oi");
    expect(await rolagem(p)).toBe(0);
  });

  it("elemento fora da área visível continua sendo trazido para a tela", async () => {
    covers("B12");
    const p = await abrir("longa.html?b12-fora");
    dados(await amb.chamar("hover", { ref: await ref("Fim da página") }));
    const caixa = (await p.locator("#fundo").boundingBox())!;
    expect(caixa.y).toBeGreaterThanOrEqual(0);
    expect(caixa.y + caixa.height).toBeLessThanOrEqual(p.viewportSize()!.height);
  });
});
