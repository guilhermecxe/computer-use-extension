import { describe, expect, it } from "vitest";
import { dimensoesPng, formatarArvore, interpretarTeclas, MODIFICADORES, procurar, truncar, verificarUrl, type NoAx } from "./util.ts";

describe("truncar", () => {
  it("corta e avisa só quando passa do limite", () => {
    expect(truncar("abcdef", 3)).toEqual({ texto: "abc", truncado: true });
    expect(truncar("abc", 3)).toEqual({ texto: "abc", truncado: false });
  });
});

describe("verificarUrl", () => {
  it.each(["https://exemplo.com", "http://127.0.0.1:8080/a", "about:blank", "file:///C:/a.html"])("aceita %s", (u) => {
    expect(verificarUrl(u).ok).toBe(true);
  });
  it.each([
    "edge://settings", "chrome://flags", "about:config", "javascript:alert(1)", "não é url",
    "chrome-extension://abc/x.html", "https://chromewebstore.google.com/detail/x",
    "https://chrome.google.com/webstore/x", "https://microsoftedge.microsoft.com/addons/x",
  ])("recusa %s", (u) => {
    expect(verificarUrl(u).ok).toBe(false);
  });
  it("não confunde outros caminhos do mesmo host com a loja", () => {
    expect(verificarUrl("https://chrome.google.com/intl/pt-BR/").ok).toBe(true);
  });
});

describe("dimensoesPng", () => {
  it("lê largura e altura do cabeçalho", () => {
    // PNG 3x2 mínimo (só assinatura + IHDR importam)
    const bytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
      0, 0, 0, 3, 0, 0, 0, 2, 8, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    const b64 = btoa(String.fromCharCode(...bytes));
    expect(dimensoesPng(b64)).toEqual({ largura: 3, altura: 2 });
  });
});

const no = (nodeId: string, role: string, name: string, childIds: string[] = [], extra: Partial<NoAx> = {}): NoAx => ({
  nodeId, role: { value: role }, name: { value: name }, childIds, backendDOMNodeId: Number(nodeId), ...extra,
});
const arvore: NoAx[] = [
  no("1", "RootWebArea", "Página", ["2", "4", "6"]),
  no("2", "heading", "Título", ["3"], { parentId: "1" }),
  no("3", "StaticText", "Título", [], { parentId: "2" }),
  no("4", "button", "Enviar", ["5"], { parentId: "1" }),
  no("5", "StaticText", "Enviar", [], { parentId: "4" }),
  no("6", "generic", "", ["7"], { parentId: "1" }),
  no("7", "StaticText", "Passe o mouse", [], { parentId: "6" }),
];

describe("formatarArvore", () => {
  it("mostra papéis e nomes, com refs só nos interativos, sem repetir texto do pai", () => {
    const texto = formatarArvore(arvore, (n) => `e${n.backendDOMNodeId}`);
    expect(texto).toBe(
      ['- documento "Página"', '  - heading "Título"', '  - button "Enviar" [ref=e4]', '  - texto "Passe o mouse"'].join("\n"),
    );
  });
  it("somente interativos", () => {
    expect(formatarArvore(arvore, (n) => `e${n.backendDOMNodeId}`, true)).toBe('- button "Enviar" [ref=e4]');
  });
});

describe("procurar", () => {
  it("prefere elementos a nós de texto e aceita papel", () => {
    expect(procurar(arvore, "enviar").map((n) => n.nodeId)).toEqual(["4", "5"]);
    expect(procurar(arvore, "button").map((n) => n.nodeId)).toEqual(["4"]);
    expect(procurar(arvore, "passe o mouse").map((n) => n.nodeId)).toEqual(["7"]);
  });
  it("aceita o nome ARIA do papel (img → image)", () => {
    const comImagem: NoAx[] = [
      { nodeId: "9", ignored: false, backendDOMNodeId: 9, role: { value: "image" }, name: { value: "ok" } },
    ];
    expect(procurar(comImagem, "img").map((n) => n.nodeId)).toEqual(["9"]);
  });
});

describe("interpretarTeclas", () => {
  it("combinações com modificadores", () => {
    const r = interpretarTeclas("ctrl+a");
    expect(r.modificadores).toBe(MODIFICADORES.ctrl);
    expect(r.tecla).toMatchObject({ key: "a", code: "KeyA", windowsVirtualKeyCode: 65 });
    expect(r.tecla.text).toBeUndefined();
  });
  it("teclas especiais e caracteres simples", () => {
    expect(interpretarTeclas("Enter").tecla).toMatchObject({ key: "Enter", text: "\r" });
    expect(interpretarTeclas("x").tecla).toMatchObject({ key: "x", text: "x" });
    expect(interpretarTeclas("shift+ArrowDown").modificadores).toBe(MODIFICADORES.shift);
  });
  it("recusa teclas desconhecidas", () => {
    expect(() => interpretarTeclas("ctrl+Banana")).toThrow(/desconhecida/);
    expect(() => interpretarTeclas("hiper+a")).toThrow(/Modificador/);
  });
});
