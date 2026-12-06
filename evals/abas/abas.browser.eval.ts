// Evals do grupo de abas dedicado.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import { dados, esperar, iniciarAmbiente, paginaCom, idDaAba, type Ambiente } from "../_support/ambiente.ts";

let amb: Ambiente;
beforeAll(async () => { amb = await iniciarAmbiente(); });
afterAll(async () => { await amb?.encerrar(); });

type Aba = { id: number; url: string; titulo: string; alvo: boolean };
const listar = async (): Promise<Aba[]> => dados(await amb.chamar("tabs_list")).abas;

/** Fecha todas as abas do grupo, para cada teste começar do zero. */
beforeEach(async () => {
  for (const a of await listar()) dados(await amb.chamar("tab_close", { id: a.id }));
});

const grupoDaAba = (id: number) =>
  amb.extensao.evaluate(async (abaId) => {
    const aba = await chrome.tabs.get(abaId);
    if (aba.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) return null;
    const g = await chrome.tabGroups.get(aba.groupId);
    return { id: g.id, titulo: g.title };
  }, id);

describe("grupo dedicado", () => {
  it("tab_create abre a aba no grupo, como aba alvo", async () => {
    covers("B1");
    const url = amb.paginas.url("simples.html?b1");
    const nova = dados(await amb.chamar("tab_create", { url }));
    expect(typeof nova.id).toBe("number");
    await paginaCom(amb.contexto, "simples.html?b1");
    expect(await grupoDaAba(nova.id)).not.toBeNull();
    const abas = await listar();
    expect(abas.find((a) => a.id === nova.id)?.alvo).toBe(true);
  });

  it("o grupo se chama Claude", async () => {
    covers("B6");
    const nova = dados(await amb.chamar("tab_create", {}));
    expect((await grupoDaAba(nova.id))?.titulo).toBe("Claude");
  });

  it("tabs_list traz id, URL, título e a aba alvo", async () => {
    covers("B2");
    const a = dados(await amb.chamar("tab_create", { url: amb.paginas.url("simples.html?b2a") }));
    const b = dados(await amb.chamar("tab_create", { url: amb.paginas.url("segunda.html?b2b") }));
    await esperar(async () => (await listar()).find((x) => x.id === b.id)?.titulo === "Segunda", 5000, "título carregar");
    const abas = await listar();
    expect(abas.map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
    const ab = abas.find((x) => x.id === b.id)!;
    expect(ab.url).toContain("segunda.html?b2b");
    expect(ab.alvo).toBe(true);
    expect(abas.filter((x) => x.alvo)).toHaveLength(1);
  });

  it("tab_select muda a aba alvo e as tools sem 'aba' agem nela", async () => {
    covers("B3");
    const a = dados(await amb.chamar("tab_create", { url: amb.paginas.url("simples.html?b3a") }));
    dados(await amb.chamar("tab_create", { url: amb.paginas.url("simples.html?b3b") }));
    dados(await amb.chamar("tab_select", { id: a.id }));
    expect((await listar()).find((x) => x.id === a.id)?.alvo).toBe(true);
    dados(await amb.chamar("navigate", { url: amb.paginas.url("segunda.html?b3a-depois") }));
    expect((await listar()).find((x) => x.id === a.id)?.url).toContain("segunda.html?b3a-depois");
    await paginaCom(amb.contexto, "simples.html?b3b");
  });

  it("tab_close fecha a aba; se era a alvo, nenhuma fica como alvo", async () => {
    covers("B4");
    dados(await amb.chamar("tab_create", { url: amb.paginas.url("simples.html?b4a") }));
    const b = dados(await amb.chamar("tab_create", { url: amb.paginas.url("simples.html?b4b") }));
    expect(dados(await amb.chamar("tab_close", { id: b.id })).fechada).toBe(b.id);
    await esperar(async () => !amb.contexto.pages().some((p) => p.url().includes("b4b")), 5000, "aba fechar");
    const abas = await listar();
    expect(abas.some((x) => x.id === b.id)).toBe(false);
    expect(abas.some((x) => x.alvo)).toBe(false);
  });

  it("tool de página sem aba alvo cria uma aba no grupo", async () => {
    covers("B5");
    expect(await listar()).toHaveLength(0);
    dados(await amb.chamar("navigate", { url: amb.paginas.url("simples.html?b5") }));
    const abas = await listar();
    expect(abas).toHaveLength(1);
    expect(abas[0]!.alvo).toBe(true);
    expect(await grupoDaAba(abas[0]!.id)).not.toBeNull();
  });
});

describe("abas do usuário", () => {
  it("nenhuma tool age sobre uma aba fora do grupo", async () => {
    covers("I1");
    const pessoal = await amb.contexto.newPage();
    await pessoal.goto(amb.paginas.url("simples.html?pessoal-i1"));
    const id = await idDaAba(amb.navegador, "pessoal-i1");

    const tentativas: Array<[string, Record<string, unknown>]> = [
      ["tab_select", { id }],
      ["tab_close", { id }],
      ["navigate", { aba: id, url: amb.paginas.url("segunda.html") }],
      ["get_text", { aba: id }],
      ["click", { aba: id, x: 10, y: 10 }],
      ["evaluate_js", { aba: id, codigo: "document.title = 'mexido'" }],
    ];
    for (const [nome, args] of tentativas) {
      const r = await amb.chamar(nome, args);
      expect(r.isError, `${nome} deveria recusar a aba do usuário`).toBe(true);
    }
    expect(pessoal.isClosed()).toBe(false);
    expect(pessoal.url()).toContain("simples.html?pessoal-i1");
    expect(await pessoal.title()).toBe("Simples");
    await pessoal.close();
  });

  it("abas fora do grupo nunca aparecem em tabs_list", async () => {
    covers("I2");
    const pessoal = await amb.contexto.newPage();
    await pessoal.goto(amb.paginas.url("simples.html?pessoal-i2"));
    dados(await amb.chamar("tab_create", { url: amb.paginas.url("simples.html?grupo-i2") }));
    const urls = (await listar()).map((a) => a.url);
    expect(urls.some((u) => u.includes("grupo-i2"))).toBe(true);
    expect(urls.some((u) => u.includes("pessoal-i2"))).toBe(false);
    await pessoal.close();
  });
});
