// Evals de leitura da página.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import { dados, eventos, iniciarAmbiente, imagem, paginaCom, type Ambiente } from "../_support/ambiente.ts";

let amb: Ambiente;
beforeAll(async () => { amb = await iniciarAmbiente(); });
afterAll(async () => { await amb?.encerrar(); });

const abrir = async (caminho: string) => dados(await amb.chamar("navigate", { url: amb.paginas.url(caminho) }));
const refDe = (arvore: string, nome: string) => arvore.split("\n").find((l) => l.includes(nome))?.match(/\[ref=([^\]]+)\]/)?.[1];

describe("imagens", () => {
  it("screenshot devolve imagem da área visível com as dimensões", async () => {
    covers("B1");
    await abrir("simples.html?b1");
    const r = await amb.chamar("screenshot");
    const img = imagem(r);
    expect(img.mimeType).toMatch(/^image\/(png|jpeg|webp)$/);
    expect(Buffer.from(img.data, "base64").length).toBeGreaterThan(100);
    const { largura, altura } = dados(r);
    expect(largura).toBeGreaterThan(0);
    expect(altura).toBeGreaterThan(0);
    expect(largura / altura).toBeCloseTo(1280 / 720, 1);
  });

  it("screenshot da página inteira é mais alto que a área visível", async () => {
    covers("B2");
    await abrir("longa.html?b2");
    const visivel = dados(await amb.chamar("screenshot"));
    const inteira = dados(await amb.chamar("screenshot", { paginaInteira: true }));
    expect(inteira.altura / inteira.largura).toBeGreaterThan(visivel.altura / visivel.largura * 2);
  });

  it("zoom devolve só a região, na proporção dela e sem reduzir a resolução", async () => {
    covers("B3");
    await abrir("interacao.html?b3");
    const r = await amb.chamar("zoom", { regiao: [40, 80, 240, 180] });
    imagem(r);
    const { largura, altura } = dados(r);
    expect(largura).toBeGreaterThanOrEqual(200);
    expect(altura).toBeGreaterThanOrEqual(100);
    expect(largura / altura).toBeCloseTo(2, 1);
  });
});

describe("texto estruturado", () => {
  it("snapshot traz papéis, nomes e refs dos elementos interativos", async () => {
    covers("B4");
    await abrir("interacao.html?b4");
    const { arvore } = dados(await amb.chamar("snapshot"));
    expect(arvore).toContain("Página de interação");
    const linhaBotao = arvore.split("\n").find((l: string) => l.includes("Botão principal"));
    expect(linhaBotao).toMatch(/button/i);
    expect(linhaBotao).toMatch(/\[ref=[^\]]+\]/);
    for (const nome of ["Nome", "Cor", "Aceito os termos"]) expect(refDe(arvore, nome), nome).toBeTruthy();
  });

  it("snapshot com somenteInterativos omite o que não é interativo", async () => {
    covers("B5");
    await abrir("interacao.html?b5");
    const { arvore } = dados(await amb.chamar("snapshot", { somenteInterativos: true }));
    expect(arvore).toContain("Botão principal");
    expect(arvore).not.toContain("Página de interação");
  });

  it("find acha elementos por texto e por papel", async () => {
    covers("B6");
    await abrir("interacao.html?b6");
    const porTexto = dados(await amb.chamar("find", { consulta: "Botão principal" })).resultados;
    expect(porTexto[0]).toMatchObject({ papel: expect.stringMatching(/button/i), nome: "Botão principal" });
    expect(porTexto[0].ref).toBeTruthy();
    const porPapel = dados(await amb.chamar("find", { consulta: "checkbox" })).resultados;
    expect(porPapel.some((r: any) => r.nome.includes("Aceito os termos"))).toBe(true);
  });

  it("get_text devolve o texto visível sem marcação", async () => {
    covers("B7");
    await abrir("simples.html?b7");
    const { texto } = dados(await amb.chamar("get_text"));
    expect(texto).toContain("Texto de exemplo");
    expect(texto).not.toContain("<p>");
  });

  it("get_html devolve o HTML da página ou de um elemento", async () => {
    covers("B8");
    await abrir("interacao.html?b8");
    expect(dados(await amb.chamar("get_html")).html).toContain("<h1>Página de interação</h1>");
    const [achado] = dados(await amb.chamar("find", { consulta: "Botão principal" })).resultados;
    const { html } = dados(await amb.chamar("get_html", { ref: achado.ref }));
    expect(html.trim()).toMatch(/^<button[^>]*>Botão principal<\/button>$/);
  });

  it("saídas grandes são cortadas e o resultado avisa", async () => {
    covers("B9");
    await abrir("grande.html?b9");
    const t = dados(await amb.chamar("get_text", { maxCaracteres: 1000 }));
    expect(t.truncado).toBe(true);
    expect(t.texto.length).toBeLessThanOrEqual(1200);
    const h = dados(await amb.chamar("get_html", { maxCaracteres: 1000 }));
    expect(h.truncado).toBe(true);
    expect(h.html.length).toBeLessThanOrEqual(1200);
    const s = dados(await amb.chamar("snapshot", { maxCaracteres: 1000 }));
    expect(s.truncado).toBe(true);
    expect(s.arvore.length).toBeLessThanOrEqual(1200);
    const pequeno = dados(await amb.chamar("get_text", { maxCaracteres: 1_000_000 }));
    expect(pequeno.truncado).toBe(false);
  });
});

describe("refs", () => {
  it("uma ref aponta para o mesmo elemento em qualquer tool até a página navegar", async () => {
    covers("I1");
    await abrir("interacao.html?i1");
    const { arvore } = dados(await amb.chamar("snapshot"));
    const ref = refDe(arvore, "Botão principal")!;
    expect(dados(await amb.chamar("get_html", { ref })).html).toContain("Botão principal");
    const [achado] = dados(await amb.chamar("find", { consulta: "Botão principal" })).resultados;
    expect(dados(await amb.chamar("get_html", { ref: achado.ref })).html).toContain("Botão principal");
    dados(await amb.chamar("click", { ref }));
    const pagina = await paginaCom(amb.contexto, "interacao.html?i1");
    expect((await eventos(pagina)).some((e) => e.tipo === "click" && e.alvo === "botao")).toBe(true);
  });
});
