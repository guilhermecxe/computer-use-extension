/** Execução das tools na extensão. Cada uma recebe os argumentos já validados pelo servidor. */
import type { Imagem } from "../shared/protocolo.ts";
import * as abas from "./abas.ts";
import { avaliar, enviar, esperarMs, estadoDa } from "./cdp.ts";
import {
  dimensoesPng, formatarArvore, interpretarTeclas, MODIFICADORES, procurar, truncar, verificarUrl, type NoAx,
} from "./util.ts";

export interface Saida {
  dados?: Record<string, unknown>;
  texto?: string;
  imagem?: Imagem;
}
type Args = Record<string, any>;

// ── navegação ─────────────────────────────────────────────────────────────────

async function loaderAtual(tabId: number): Promise<string> {
  const { frameTree } = await enviar(tabId, "Page.getFrameTree");
  return frameTree.frame.loaderId;
}

/** Espera um documento novo (loaderId diferente) terminar de carregar. */
async function esperarDocumentoNovo(tabId: number, loaderAnterior: string, timeoutMs = 30_000): Promise<void> {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    try {
      if ((await loaderAtual(tabId)) !== loaderAnterior && (await avaliar(tabId, "document.readyState")) === "complete")
        return;
    } catch {
      /* contexto trocando durante a navegação */
    }
    await esperarMs(100);
  }
  throw new Error(`A página não terminou de carregar em ${timeoutMs / 1000} s.`);
}

async function infoPagina(tabId: number): Promise<{ url: string; titulo: string }> {
  return avaliar(tabId, "({ url: location.href, titulo: document.title })");
}

async function navegarPara(tabId: number, url: string): Promise<{ url: string; titulo: string }> {
  const v = verificarUrl(url);
  if (!v.ok) throw new Error(v.motivo);
  const anterior = await loaderAtual(tabId);
  const r = await enviar(tabId, "Page.navigate", { url });
  if (r.errorText) throw new Error(`Não foi possível abrir ${url}: ${r.errorText}`);
  if (r.loaderId) await esperarDocumentoNovo(tabId, anterior);
  return infoPagina(tabId);
}

async function navegarHistorico(tabId: number, passo: -1 | 1): Promise<{ url: string; titulo: string }> {
  const { currentIndex, entries } = await enviar(tabId, "Page.getNavigationHistory");
  const entrada = entries[currentIndex + passo];
  if (!entrada) throw new Error(passo < 0 ? "Não há página anterior no histórico." : "Não há página seguinte no histórico.");
  const v = verificarUrl(entrada.url);
  if (!v.ok) throw new Error(v.motivo);
  const anterior = await loaderAtual(tabId);
  await enviar(tabId, "Page.navigateToHistoryEntry", { entryId: entrada.id });
  await esperarDocumentoNovo(tabId, anterior);
  return infoPagina(tabId);
}

async function esperarCondicao(tabId: number, expressao: string, timeoutMs: number, descricao: string): Promise<void> {
  const fim = Date.now() + timeoutMs;
  for (;;) {
    try {
      if (await avaliar(tabId, expressao)) return;
    } catch {
      /* página navegando */
    }
    if (Date.now() >= fim) throw new Error(`Tempo esgotado (${timeoutMs} ms) esperando ${descricao}.`);
    await esperarMs(100);
  }
}

const textoDaPagina = `(document.body ? document.body.innerText : "")`;

/** Espera algum nó de acessibilidade combinar (ou nenhum, se `sumir`) com a consulta, como em `find`. */
async function esperarElemento(tabId: number, consulta: string, sumir: boolean, timeoutMs: number): Promise<NoAx | undefined> {
  const fim = Date.now() + timeoutMs;
  for (;;) {
    try {
      const achado = procurar(await arvoreAx(tabId), consulta, 1)[0];
      if (sumir ? !achado : achado) return achado;
    } catch {
      /* página navegando */
    }
    if (Date.now() >= fim)
      throw new Error(`Tempo esgotado (${timeoutMs} ms) esperando o elemento "${consulta}" ${sumir ? "sumir" : "aparecer"}.`);
    await esperarMs(150);
  }
}

// ── refs e coordenadas ────────────────────────────────────────────────────────

class RefInvalida extends Error {
  constructor(ref: string) {
    super(`A ref "${ref}" não existe mais (a página mudou ou o elemento sumiu). Tire um novo snapshot (ou use find) e tente de novo.`);
  }
}

async function arvoreAx(tabId: number): Promise<NoAx[]> {
  await enviar(tabId, "DOM.getDocument", { depth: 0 });
  return (await enviar(tabId, "Accessibility.getFullAXTree")).nodes as NoAx[];
}

function registrarRef(tabId: number, n: NoAx): string | undefined {
  if (n.backendDOMNodeId === undefined) return undefined;
  const ref = `e${n.backendDOMNodeId}`;
  estadoDa(tabId).refs.set(ref, n.backendDOMNodeId);
  return ref;
}

async function objetoDaRef(tabId: number, ref: string): Promise<string> {
  const backendNodeId = estadoDa(tabId).refs.get(ref);
  if (backendNodeId === undefined) throw new RefInvalida(ref);
  try {
    const { object } = await enviar(tabId, "DOM.resolveNode", { backendNodeId });
    const conectado = await chamarEm(tabId, object.objectId, "function () { return this.isConnected; }");
    if (!conectado) throw new Error();
    return object.objectId;
  } catch {
    throw new RefInvalida(ref);
  }
}

async function chamarEm(tabId: number, objectId: string, funcao: string, args: unknown[] = []): Promise<any> {
  const r = await enviar(tabId, "Runtime.callFunctionOn", {
    objectId,
    functionDeclaration: funcao,
    arguments: args.map((value) => ({ value })),
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value;
}

/** Elemento de uma ref (nós de texto viram o elemento pai). */
const ELEMENTO = "(this.nodeType === Node.TEXT_NODE ? this.parentElement : this)";

/** Rola até o elemento só se o centro dele estiver fora da área visível (rolar fecha menus suspensos). */
const ROLAR_SE_PRECISO = `function rolarSePreciso(el) {
  const b = el.getBoundingClientRect();
  const x = b.left + b.width / 2, y = b.top + b.height / 2;
  const visivel = x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight;
  if (!visivel) el.scrollIntoView({ block: "center", inline: "center" });
  return visivel;
}`;

/** Centro do elemento em coordenadas CSS da área visível, rolando até ele se preciso. */
async function centroDaRef(tabId: number, ref: string): Promise<{ x: number; y: number }> {
  const objectId = await objetoDaRef(tabId, ref);
  return chamarEm(tabId, objectId, `function () {
    const el = ${ELEMENTO};
    ${ROLAR_SE_PRECISO}
    rolarSePreciso(el);
    const b = el.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }`);
}

async function razaoDePixels(tabId: number): Promise<number> {
  return (await avaliar<number>(tabId, "window.devicePixelRatio")) || 1;
}

/** Alvo {ref} ou {x, y} (pixels do screenshot) → coordenadas CSS da área visível. */
async function pontoDoAlvo(tabId: number, a: Args): Promise<{ x: number; y: number }> {
  if (typeof a.ref === "string") return centroDaRef(tabId, a.ref);
  if (typeof a.x === "number" && typeof a.y === "number") {
    const dpr = await razaoDePixels(tabId);
    return { x: a.x / dpr, y: a.y / dpr };
  }
  throw new Error("Informe o alvo: `ref` ou `x` e `y`.");
}

// ── entrada (mouse e teclado) ─────────────────────────────────────────────────

const BOTOES = { esquerdo: ["left", 1], direito: ["right", 2], meio: ["middle", 4] } as const;

async function mouse(tabId: number, type: string, p: { x: number; y: number }, extra: object = {}): Promise<void> {
  await enviar(tabId, "Input.dispatchMouseEvent", { type, x: p.x, y: p.y, ...extra });
}

/**
 * Roda na página: rola, como a roda do mouse faria, o primeiro ancestral rolável do elemento no ponto
 * que ainda pode andar na direção pedida; sem nenhum, rola o documento.
 */
const rolarPorScript = `function (x, y, dx, dy) {
  const doc = document.scrollingElement || document.documentElement;
  const podeRolar = (el) => {
    if (el === doc) return true;
    const s = getComputedStyle(el);
    const rolaY = dy !== 0 && /(auto|scroll|overlay)/.test(s.overflowY) && el.scrollHeight > el.clientHeight;
    const rolaX = dx !== 0 && /(auto|scroll|overlay)/.test(s.overflowX) && el.scrollWidth > el.clientWidth;
    if (!rolaY && !rolaX) return false;
    if (dy > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && !rolaX) return false;
    if (dy < 0 && el.scrollTop <= 0 && !rolaX) return false;
    return true;
  };
  let el = document.elementFromPoint(x, y);
  while (el && el !== doc && !podeRolar(el)) el = el.parentElement;
  (el || doc).scrollBy({ left: dx, top: dy, behavior: "instant" });
}`;

async function clicar(tabId: number, p: { x: number; y: number }, botao: keyof typeof BOTOES = "esquerdo", cliques = 1, modificadores = 0) {
  const [button, buttons] = BOTOES[botao];
  await mouse(tabId, "mouseMoved", p, { modifiers: modificadores });
  for (let i = 1; i <= cliques; i++) {
    await mouse(tabId, "mousePressed", p, { button, buttons, clickCount: i, modifiers: modificadores });
    await mouse(tabId, "mouseReleased", p, { button, buttons: 0, clickCount: i, modifiers: modificadores });
  }
}

async function pressionar(tabId: number, combinacao: string): Promise<void> {
  const { modificadores, tecla } = interpretarTeclas(combinacao);
  const base = {
    modifiers: modificadores,
    key: tecla.key,
    code: tecla.code,
    windowsVirtualKeyCode: tecla.windowsVirtualKeyCode,
    nativeVirtualKeyCode: tecla.windowsVirtualKeyCode,
  };
  await enviar(tabId, "Input.dispatchKeyEvent", {
    type: tecla.text ? "keyDown" : "rawKeyDown",
    ...base,
    ...(tecla.text ? { text: tecla.text, unmodifiedText: tecla.text } : {}),
  });
  await enviar(tabId, "Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

async function focar(tabId: number, ref: string): Promise<void> {
  const objectId = await objetoDaRef(tabId, ref);
  await chamarEm(tabId, objectId, `function () {
    const el = ${ELEMENTO};
    ${ROLAR_SE_PRECISO}
    rolarSePreciso(el);
    el.focus({ preventScroll: true });
    if (typeof el.setSelectionRange === "function" && typeof el.value === "string") {
      try { el.setSelectionRange(el.value.length, el.value.length); } catch {}
    }
  }`);
}

// ── tools ─────────────────────────────────────────────────────────────────────

const ok: Saida = { dados: { ok: true } };

export const EXECUTORES: Record<string, (a: Args) => Promise<Saida>> = {
  // abas
  async tabs_list() {
    return { dados: { abas: await abas.listar() } };
  },
  async tab_create(a) {
    if (a.url) {
      const v = verificarUrl(a.url);
      if (!v.ok) throw new Error(v.motivo);
    }
    const id = await abas.criarAbaEmBranco();
    const info = a.url ? await navegarPara(id, a.url) : await infoPagina(id);
    return { dados: { id, ...info } };
  },
  async tab_select(a) {
    await abas.selecionar(a.id);
    return { dados: { id: a.id, ...(await infoPagina(a.id)) } };
  },
  async tab_close(a) {
    await abas.fechar(a.id);
    return { dados: { fechada: a.id } };
  },

  // navegação
  async navigate(a) {
    if (!a.url === !a.acao) throw new Error("Informe `url` ou `acao` (voltar, avancar, recarregar), um dos dois.");
    const id = await abas.resolverAba(a.aba);
    if (a.url) return { dados: await navegarPara(id, a.url) };
    if (a.acao === "recarregar") {
      const anterior = await loaderAtual(id);
      await enviar(id, "Page.reload");
      await esperarDocumentoNovo(id, anterior);
      return { dados: await infoPagina(id) };
    }
    return { dados: await navegarHistorico(id, a.acao === "voltar" ? -1 : 1) };
  },
  async wait_for(a) {
    const id = await abas.resolverAba(a.aba);
    const inicio = Date.now();
    const timeoutMs = a.timeoutMs ?? 10_000;
    if (a.segundos !== undefined) await esperarMs(a.segundos * 1000);
    if (a.texto !== undefined)
      await esperarCondicao(id, `${textoDaPagina}.includes(${JSON.stringify(a.texto)})`, timeoutMs, `o texto "${a.texto}" aparecer`);
    if (a.textoSumir !== undefined)
      await esperarCondicao(id, `!${textoDaPagina}.includes(${JSON.stringify(a.textoSumir)})`, timeoutMs, `o texto "${a.textoSumir}" sumir`);
    let ref: string | undefined;
    if (a.elemento !== undefined) ref = registrarRef(id, (await esperarElemento(id, a.elemento, false, timeoutMs))!);
    if (a.elementoSumir !== undefined) await esperarElemento(id, a.elementoSumir, true, timeoutMs);
    if ([a.segundos, a.texto, a.textoSumir, a.elemento, a.elementoSumir].every((v) => v === undefined))
      throw new Error("Informe `texto`, `textoSumir`, `elemento`, `elementoSumir` ou `segundos`.");
    return { dados: ref === undefined ? { esperouMs: Date.now() - inicio } : { esperouMs: Date.now() - inicio, ref } };
  },

  // leitura
  async screenshot(a) {
    const id = await abas.resolverAba(a.aba);
    // Recorta exatamente a área visível que a página enxerga (pode diferir do tamanho físico da janela
    // quando há emulação de viewport); assim pixels do screenshot / devicePixelRatio = coordenadas CSS.
    const { cssContentSize: c, cssVisualViewport: v } = await enviar(id, "Page.getLayoutMetrics");
    const params = a.paginaInteira
      ? {
          format: "png",
          captureBeyondViewport: true,
          clip: { x: 0, y: 0, width: Math.ceil(c.width), height: Math.min(Math.ceil(c.height), 16_000), scale: 1 },
        }
      : { format: "png", clip: { x: v.pageX, y: v.pageY, width: v.clientWidth, height: v.clientHeight, scale: 1 } };
    const { data } = await enviar(id, "Page.captureScreenshot", params);
    const dim = dimensoesPng(data);
    return { imagem: { data, mimeType: "image/png" }, dados: dim, texto: `Screenshot ${dim.largura}x${dim.altura}` };
  },
  async zoom(a) {
    const id = await abas.resolverAba(a.aba);
    const [x0, y0, x1, y1] = a.regiao as number[];
    if (!(x1! > x0! && y1! > y0!)) throw new Error("Região inválida: use [x0, y0, x1, y1] com x1 > x0 e y1 > y0.");
    const dpr = await razaoDePixels(id);
    const { cssVisualViewport: v } = await enviar(id, "Page.getLayoutMetrics");
    const largura = (x1! - x0!) / dpr;
    const altura = (y1! - y0!) / dpr;
    const escala = Math.min(4, Math.max(1, 1200 / largura));
    const { data } = await enviar(id, "Page.captureScreenshot", {
      format: "png",
      clip: { x: v.pageX + x0! / dpr, y: v.pageY + y0! / dpr, width: largura, height: altura, scale: escala },
    });
    const dim = dimensoesPng(data);
    return { imagem: { data, mimeType: "image/png" }, dados: dim, texto: `Zoom ${dim.largura}x${dim.altura}` };
  },
  async snapshot(a) {
    const id = await abas.resolverAba(a.aba);
    const nos = await arvoreAx(id);
    const { texto, truncado } = truncar(formatarArvore(nos, (n) => registrarRef(id, n), a.somenteInterativos), a.maxCaracteres);
    return { dados: { arvore: texto, truncado }, texto: truncado ? `${texto}\n[saída cortada]` : texto };
  },
  async find(a) {
    const id = await abas.resolverAba(a.aba);
    const resultados = procurar(await arvoreAx(id), a.consulta).map((n) => ({
      ref: registrarRef(id, n)!,
      papel: n.role?.value ?? "",
      nome: (n.name?.value ?? "").trim(),
    }));
    return { dados: { resultados } };
  },
  async get_text(a) {
    const id = await abas.resolverAba(a.aba);
    const { texto, truncado } = truncar((await avaliar<string>(id, textoDaPagina)) ?? "", a.maxCaracteres);
    return { dados: { texto, truncado }, texto: truncado ? `${texto}\n[saída cortada]` : texto };
  },
  async get_html(a) {
    const id = await abas.resolverAba(a.aba);
    const html = a.ref
      ? await chamarEm(id, await objetoDaRef(id, a.ref), `function () { return ${ELEMENTO}.outerHTML; }`)
      : await avaliar<string>(id, "document.documentElement.outerHTML");
    const r = truncar(html ?? "", a.maxCaracteres);
    return { dados: { html: r.texto, truncado: r.truncado }, texto: r.truncado ? `${r.texto}\n[saída cortada]` : r.texto };
  },

  // ações
  async click(a) {
    const id = await abas.resolverAba(a.aba);
    const mods = (a.modificadores ?? []).reduce((m: number, k: keyof typeof MODIFICADORES) => m | MODIFICADORES[k], 0);
    await clicar(id, await pontoDoAlvo(id, a), a.botao ?? "esquerdo", a.cliques ?? 1, mods);
    return ok;
  },
  async hover(a) {
    const id = await abas.resolverAba(a.aba);
    await mouse(id, "mouseMoved", await pontoDoAlvo(id, a));
    return ok;
  },
  async type(a) {
    const id = await abas.resolverAba(a.aba);
    if (a.ref) await focar(id, a.ref);
    await enviar(id, "Input.insertText", { text: a.texto });
    return ok;
  },
  async press_key(a) {
    const id = await abas.resolverAba(a.aba);
    interpretarTeclas(a.teclas); // valida antes de enviar qualquer tecla
    for (let i = 0; i < (a.repetir ?? 1); i++) await pressionar(id, a.teclas);
    return ok;
  },
  async scroll(a) {
    const id = await abas.resolverAba(a.aba);
    const p = await pontoDoAlvo(id, { x: a.x, y: a.y });
    const passo = 100 * (a.quantidade ?? 3);
    const delta = {
      cima: { deltaX: 0, deltaY: -passo }, baixo: { deltaX: 0, deltaY: passo },
      esquerda: { deltaX: -passo, deltaY: 0 }, direita: { deltaX: passo, deltaY: 0 },
    }[a.direcao as "cima"]!;
    // Com a página oculta (aba em segundo plano, janela minimizada ou encoberta), o navegador não
    // confirma eventos de roda até a página voltar a ser desenhada: a tool travaria e a rolagem
    // aconteceria depois. Nesse caso rola por script o elemento rolável sob o ponto.
    if ((await avaliar<string>(id, "document.visibilityState")) === "hidden") {
      await avaliar(id, `(${rolarPorScript})(${p.x}, ${p.y}, ${delta.deltaX}, ${delta.deltaY})`);
      return ok;
    }
    await mouse(id, "mouseWheel", p, delta);
    await esperarMs(300);
    return ok;
  },
  async scroll_to(a) {
    const id = await abas.resolverAba(a.aba);
    await chamarEm(id, await objetoDaRef(id, a.ref), `function () { ${ELEMENTO}.scrollIntoView({ block: "center" }); }`);
    return ok;
  },
  async fill_form(a) {
    const id = await abas.resolverAba(a.aba);
    for (const campo of a.campos as { ref: string; valor: string | boolean }[]) {
      const objectId = await objetoDaRef(id, campo.ref);
      const tipo: string = await chamarEm(id, objectId, `function () {
        const el = ${ELEMENTO};
        if (el instanceof HTMLSelectElement) return "select";
        if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) return "marcar";
        return "texto";
      }`);
      if (tipo === "select") {
        await chamarEm(id, objectId, `function (valor) {
          const el = ${ELEMENTO};
          const opcao = [...el.options].find((o) => o.value === valor || o.text.trim() === valor);
          if (!opcao) throw new Error("Opção não encontrada: " + valor);
          el.value = opcao.value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        }`, [String(campo.valor)]);
      } else if (tipo === "marcar") {
        const marcado: boolean = await chamarEm(id, objectId, `function () { return ${ELEMENTO}.checked; }`);
        if (marcado !== Boolean(campo.valor)) await clicar(id, await centroDaRef(id, campo.ref));
      } else {
        await focar(id, campo.ref);
        await chamarEm(id, objectId, `function () { const el = ${ELEMENTO}; if (typeof el.select === "function") el.select(); }`);
        if (String(campo.valor) === "") await pressionar(id, "Backspace");
        else await enviar(id, "Input.insertText", { text: String(campo.valor) });
      }
    }
    return ok;
  },
  async drag(a) {
    const id = await abas.resolverAba(a.aba);
    const de = await pontoDoAlvo(id, a.de);
    const para = await pontoDoAlvo(id, a.para);
    await mouse(id, "mouseMoved", de);
    await mouse(id, "mousePressed", de, { button: "left", buttons: 1, clickCount: 1 });
    const passos = 8;
    for (let i = 1; i <= passos; i++)
      await mouse(id, "mouseMoved", { x: de.x + ((para.x - de.x) * i) / passos, y: de.y + ((para.y - de.y) * i) / passos }, { button: "left", buttons: 1 });
    await mouse(id, "mouseReleased", para, { button: "left", buttons: 0, clickCount: 1 });
    return ok;
  },

  // diagnóstico
  async console_messages(a) {
    const id = await abas.resolverAba(a.aba);
    let mensagens = estadoDa(id).console;
    if (a.nivel) mensagens = mensagens.filter((m) => m.nivel === a.nivel);
    if (a.padrao) mensagens = mensagens.filter((m) => m.texto.includes(a.padrao));
    return { dados: { mensagens: mensagens.slice(-(a.limite ?? 100)) } };
  },
  async network_requests(a) {
    const id = await abas.resolverAba(a.aba);
    const rede = estadoDa(id).rede;
    if (a.id) {
      const req = rede.get(a.id);
      if (!req) throw new Error(`Requisição ${a.id} não encontrada; use network_requests sem id para listar.`);
      const { body, base64Encoded } = await enviar(id, "Network.getResponseBody", { requestId: a.id });
      return { dados: { corpo: base64Encoded ? atob(body) : body, tipo: req.tipo ?? "" } };
    }
    let lista = [...rede.values()];
    if (a.padraoUrl) lista = lista.filter((r) => r.url.includes(a.padraoUrl));
    return {
      dados: { requisicoes: lista.slice(-(a.limite ?? 100)).map(({ id, url, metodo, status }) => ({ id, url, metodo, status: status ?? null })) },
    };
  },
  async evaluate_js(a) {
    const id = await abas.resolverAba(a.aba);
    const resultado = await avaliar(id, a.codigo, true);
    return { dados: { resultado: resultado === undefined ? null : resultado } };
  },
};

