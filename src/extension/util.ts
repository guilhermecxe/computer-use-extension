/** Funções puras da extensão (sem APIs do navegador), testadas em util.test.ts. */

export const MAX_CARACTERES_PADRAO = 50_000;

export function truncar(texto: string, max = MAX_CARACTERES_PADRAO): { texto: string; truncado: boolean } {
  return texto.length > max ? { texto: texto.slice(0, max), truncado: true } : { texto, truncado: false };
}

const LOJAS = [
  { host: "chromewebstore.google.com" },
  { host: "chrome.google.com", caminho: "/webstore" },
  { host: "microsoftedge.microsoft.com", caminho: "/addons" },
];

/** Só http(s), file e about:blank; nunca páginas internas do navegador nem lojas de extensões. */
export function verificarUrl(url: string): { ok: true } | { ok: false; motivo: string } {
  if (url === "about:blank") return { ok: true };
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { ok: false, motivo: `URL inválida: ${url}` };
  }
  if (!["http:", "https:", "file:"].includes(u.protocol))
    return { ok: false, motivo: `Endereços ${u.protocol} não podem ser abertos (páginas internas do navegador são bloqueadas).` };
  const loja = LOJAS.find((l) => u.hostname === l.host && (!l.caminho || u.pathname.startsWith(l.caminho)));
  if (loja) return { ok: false, motivo: "Lojas de extensões são bloqueadas." };
  return { ok: true };
}

/** Largura e altura de um PNG em base64 (lidas do cabeçalho IHDR). */
export function dimensoesPng(base64: string): { largura: number; altura: number } {
  const cabecalho = atob(base64.slice(0, 44));
  const u32 = (i: number) =>
    ((cabecalho.charCodeAt(i) << 24) | (cabecalho.charCodeAt(i + 1) << 16) | (cabecalho.charCodeAt(i + 2) << 8) |
      cabecalho.charCodeAt(i + 3)) >>> 0;
  return { largura: u32(16), altura: u32(20) };
}

// ── árvore de acessibilidade ──────────────────────────────────────────────────

export interface NoAx {
  nodeId: string;
  ignored?: boolean;
  role?: { value?: string };
  name?: { value?: string };
  childIds?: string[];
  parentId?: string;
  backendDOMNodeId?: number;
}

export const PAPEIS_INTERATIVOS = new Set([
  "button", "link", "textbox", "searchbox", "combobox", "listbox", "option", "checkbox", "radio",
  "switch", "slider", "spinbutton", "menuitem", "menuitemcheckbox", "menuitemradio", "tab", "treeitem",
]);
const PAPEIS_DE_TEXTO = new Set(["StaticText", "InlineTextBox"]);
const PAPEIS_ESTRUTURAIS = new Set(["none", "generic", "InlineTextBox", "LineBreak"]);

const papel = (n: NoAx) => n.role?.value ?? "";
const nome = (n: NoAx) => (n.name?.value ?? "").trim();
export const interativo = (n: NoAx) => PAPEIS_INTERATIVOS.has(papel(n));

/**
 * Formata a árvore em texto. `refPara` registra e devolve a ref de um nó (chamado só para interativos).
 */
export function formatarArvore(
  nos: NoAx[],
  refPara: (n: NoAx) => string | undefined,
  somenteInterativos = false,
): string {
  const porId = new Map(nos.map((n) => [n.nodeId, n]));
  const raiz = nos.find((n) => !n.parentId || !porId.has(n.parentId));
  if (!raiz) return "";
  const linhas: string[] = [];

  const visitar = (n: NoAx, nivel: number, nomeDoPai: string) => {
    const p = papel(n);
    const nm = nome(n);
    const oculto =
      n.ignored || PAPEIS_ESTRUTURAIS.has(p) || (p === "StaticText" && (nm === "" || nm === nomeDoPai));
    let proximoNivel = nivel;
    if (!oculto && (!somenteInterativos || interativo(n))) {
      const ref = interativo(n) ? refPara(n) : undefined;
      const rotulo = p === "RootWebArea" ? "documento" : p === "StaticText" ? "texto" : p;
      const recuo = somenteInterativos ? "" : "  ".repeat(nivel);
      linhas.push(`${recuo}- ${rotulo}${nm ? ` "${nm}"` : ""}${ref ? ` [ref=${ref}]` : ""}`);
      proximoNivel = nivel + 1;
    }
    for (const id of n.childIds ?? []) {
      const filho = porId.get(id);
      if (filho) visitar(filho, proximoNivel, oculto ? nomeDoPai : nm);
    }
  };
  visitar(raiz, 0, "");
  return linhas.join("\n");
}

/**
 * Nós que combinam com a consulta: pelo nome (contém, sem diferenciar maiúsculas) ou pelo papel exato.
 * Ordem: elementos antes de nós de texto; nome exato antes de parcial; interativos antes.
 */
/** Papéis ARIA cujo nome na árvore de acessibilidade do navegador é outro. */
const PAPEIS_ARIA: Record<string, string> = { img: "image", presentation: "none" };

export function procurar(nos: NoAx[], consulta: string, limite = 20): NoAx[] {
  const c = consulta.trim().toLowerCase();
  const papelConsulta = PAPEIS_ARIA[c] ?? c;
  const candidatos = nos.filter((n) => {
    if (n.ignored || n.backendDOMNodeId === undefined || papel(n) === "InlineTextBox") return false;
    return nome(n).toLowerCase().includes(c) || papel(n).toLowerCase() === papelConsulta;
  });
  const peso = (n: NoAx) =>
    (PAPEIS_DE_TEXTO.has(papel(n)) ? 100 : 0) +
    (nome(n).toLowerCase() === c || papel(n).toLowerCase() === papelConsulta ? 0 : 10) +
    (interativo(n) ? 0 : 1);
  return candidatos
    .map((n, i) => ({ n, i }))
    .sort((a, b) => peso(a.n) - peso(b.n) || a.i - b.i)
    .slice(0, limite)
    .map(({ n }) => n);
}

// ── teclado ───────────────────────────────────────────────────────────────────

export interface Tecla {
  key: string;
  code: string;
  windowsVirtualKeyCode: number;
  text?: string;
}

export const MODIFICADORES = { alt: 1, ctrl: 2, meta: 4, shift: 8 } as const;

const ESPECIAIS: Record<string, Tecla> = {
  enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  tab: { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 },
  backspace: { key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 },
  delete: { key: "Delete", code: "Delete", windowsVirtualKeyCode: 46 },
  escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
  esc: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
  space: { key: " ", code: "Space", windowsVirtualKeyCode: 32, text: " " },
  arrowleft: { key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 },
  arrowup: { key: "ArrowUp", code: "ArrowUp", windowsVirtualKeyCode: 38 },
  arrowright: { key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 },
  arrowdown: { key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 },
  home: { key: "Home", code: "Home", windowsVirtualKeyCode: 36 },
  end: { key: "End", code: "End", windowsVirtualKeyCode: 35 },
  pageup: { key: "PageUp", code: "PageUp", windowsVirtualKeyCode: 33 },
  pagedown: { key: "PageDown", code: "PageDown", windowsVirtualKeyCode: 34 },
};
for (let i = 1; i <= 12; i++) ESPECIAIS[`f${i}`] = { key: `F${i}`, code: `F${i}`, windowsVirtualKeyCode: 111 + i };

const ALIAS_MODIFICADOR: Record<string, keyof typeof MODIFICADORES> = {
  ctrl: "ctrl", control: "ctrl", shift: "shift", alt: "alt", meta: "meta", cmd: "meta", win: "meta",
};

/** "ctrl+shift+a" → modificadores (bitmask) + definição da tecla. */
export function interpretarTeclas(combinacao: string): { modificadores: number; tecla: Tecla } {
  const partes = combinacao.split("+").map((p) => p.trim()).filter(Boolean);
  if (combinacao.endsWith("++")) partes.push("+");
  if (partes.length === 0) throw new Error(`Combinação de teclas vazia: "${combinacao}"`);
  let modificadores = 0;
  for (const p of partes.slice(0, -1)) {
    const m = ALIAS_MODIFICADOR[p.toLowerCase()];
    if (!m) throw new Error(`Modificador desconhecido "${p}" em "${combinacao}"`);
    modificadores |= MODIFICADORES[m];
  }
  const ultima = partes[partes.length - 1]!;
  const especial = ESPECIAIS[ultima.toLowerCase()];
  if (especial) return { modificadores, tecla: especial };
  if ([...ultima].length !== 1) throw new Error(`Tecla desconhecida "${ultima}" em "${combinacao}"`);
  const maiuscula = ultima.toUpperCase();
  const code = /[A-Z]/.test(maiuscula) ? `Key${maiuscula}` : /[0-9]/.test(ultima) ? `Digit${ultima}` : "";
  const comTexto = (modificadores & ~MODIFICADORES.shift) === 0;
  return {
    modificadores,
    tecla: {
      key: ultima,
      code,
      windowsVirtualKeyCode: /[A-Z0-9]/.test(maiuscula) ? maiuscula.charCodeAt(0) : 0,
      ...(comTexto ? { text: ultima } : {}),
    },
  };
}
