import * as z from "zod/v4";

/**
 * Catálogo das tools do MVP: nome, descrição para o modelo e esquema dos argumentos.
 * O servidor só valida e repassa; quem executa é a extensão (src/extension/ferramentas.ts).
 */

const aba = z.number().int().optional().describe("Id da aba do grupo Claude. Sem ele, usa a aba alvo.");
const ref = z.string().describe("Ref de um elemento, obtida em snapshot ou find.");
const coordenada = z.number().describe("Coordenada em pixels do screenshot.");
const maxCaracteres = z.number().int().positive().optional().describe("Corta a saída neste tamanho (padrão 50000).");
const alvo = z.union([
  z.object({ ref }),
  z.object({ x: coordenada, y: coordenada }),
]);

export interface Ferramenta {
  nome: string;
  descricao: string;
  esquema: z.ZodObject<any>;
  /** Tempo extra que a tool pode precisar além do limite padrão (ex.: wait_for longo). */
  tempoExtraMs?: (args: Record<string, any>) => number;
}

export const FERRAMENTAS: Ferramenta[] = [
  // ── abas ──
  {
    nome: "tabs_list",
    descricao: "Lista as abas do grupo Claude (as únicas que você controla), com id, URL, título e qual é a aba alvo.",
    esquema: z.object({}),
  },
  {
    nome: "tab_create",
    descricao: "Abre uma aba nova no grupo Claude (na URL dada, ou em branco) e a torna a aba alvo.",
    esquema: z.object({ url: z.string().optional() }),
  },
  {
    nome: "tab_select",
    descricao: "Torna uma aba do grupo Claude a aba alvo das próximas ações.",
    esquema: z.object({ id: z.number().int() }),
  },
  {
    nome: "tab_close",
    descricao: "Fecha uma aba do grupo Claude.",
    esquema: z.object({ id: z.number().int() }),
  },
  // ── navegação ──
  {
    nome: "navigate",
    descricao:
      "Navega a aba: passe `url` para abrir um endereço, ou `acao` (voltar, avancar, recarregar). " +
      "Devolve a URL final e o título depois de carregar.",
    esquema: z.object({
      url: z.string().optional(),
      acao: z.enum(["voltar", "avancar", "recarregar"]).optional(),
      aba,
    }),
  },
  {
    nome: "wait_for",
    descricao:
      "Espera um texto aparecer (`texto`), sumir (`textoSumir`) ou um tempo passar (`segundos`). " +
      "Também espera um elemento aparecer (`elemento`, devolve a ref) ou sumir (`elementoSumir`), " +
      "consultando nome de acessibilidade ou papel como `find` (serve para ícones/status sem texto visível). " +
      "Dá erro se a condição não ocorrer em `timeoutMs` (padrão 10000).",
    esquema: z.object({
      texto: z.string().optional(),
      textoSumir: z.string().optional(),
      elemento: z.string().min(1).optional(),
      elementoSumir: z.string().min(1).optional(),
      segundos: z.number().nonnegative().max(60).optional(),
      timeoutMs: z.number().int().positive().max(120_000).optional(),
      aba,
    }),
    tempoExtraMs: (a) => (a.timeoutMs ?? 10_000) + (a.segundos ?? 0) * 1000,
  },
  // ── leitura ──
  {
    nome: "screenshot",
    descricao:
      "Tira um screenshot da área visível da aba (ou da página inteira com `paginaInteira`). " +
      "As coordenadas desta imagem são as que click, hover, scroll e drag aceitam.",
    esquema: z.object({ paginaInteira: z.boolean().optional(), aba }),
  },
  {
    nome: "zoom",
    descricao: "Devolve uma imagem ampliada de uma região [x0, y0, x1, y1] do screenshot, para ver detalhes.",
    esquema: z.object({ regiao: z.tuple([coordenada, coordenada, coordenada, coordenada]), aba }),
  },
  {
    nome: "snapshot",
    descricao:
      "Devolve a árvore de acessibilidade da página em texto, com papel e nome de cada elemento e " +
      "[ref=...] nos elementos interativos. Use as refs em click, type, fill_form etc.",
    esquema: z.object({ somenteInterativos: z.boolean().optional(), maxCaracteres, aba }),
  },
  {
    nome: "find",
    descricao: "Procura elementos por texto ou papel (ex.: 'Entrar', 'checkbox') e devolve refs, papel e nome.",
    esquema: z.object({ consulta: z.string().min(1), aba }),
  },
  {
    nome: "get_text",
    descricao: "Devolve o texto visível da página, sem marcação.",
    esquema: z.object({ maxCaracteres, aba }),
  },
  {
    nome: "get_html",
    descricao: "Devolve o HTML da página ou, com `ref`, só do elemento.",
    esquema: z.object({ ref: ref.optional(), maxCaracteres, aba }),
  },
  // ── ações ──
  {
    nome: "click",
    descricao:
      "Clica num elemento (`ref`) ou ponto (`x`, `y` do screenshot). Aceita botao (esquerdo, direito, meio), " +
      "cliques (1, 2, 3) e modificadores (ctrl, shift, alt, meta).",
    esquema: z.object({
      ref: ref.optional(),
      x: coordenada.optional(),
      y: coordenada.optional(),
      botao: z.enum(["esquerdo", "direito", "meio"]).optional(),
      cliques: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
      modificadores: z.array(z.enum(["ctrl", "shift", "alt", "meta"])).optional(),
      aba,
    }),
  },
  {
    nome: "hover",
    descricao: "Passa o mouse sobre um elemento (`ref`) ou ponto (`x`, `y`).",
    esquema: z.object({ ref: ref.optional(), x: coordenada.optional(), y: coordenada.optional(), aba }),
  },
  {
    nome: "type",
    descricao: "Digita o texto no elemento da `ref` ou, sem `ref`, no elemento com foco.",
    esquema: z.object({ texto: z.string(), ref: ref.optional(), aba }),
  },
  {
    nome: "press_key",
    descricao: "Pressiona teclas ou combinações, como 'Enter', 'Tab', 'ctrl+a', 'shift+ArrowDown'. `repetir` repete.",
    esquema: z.object({ teclas: z.string().min(1), repetir: z.number().int().min(1).max(100).optional(), aba }),
  },
  {
    nome: "scroll",
    descricao: "Rola a página no ponto (`x`, `y`) na direção pedida; `quantidade` em 'cliques' da roda (padrão 3).",
    esquema: z.object({
      x: coordenada,
      y: coordenada,
      direcao: z.enum(["cima", "baixo", "esquerda", "direita"]),
      quantidade: z.number().int().min(1).max(50).optional(),
      aba,
    }),
  },
  {
    nome: "scroll_to",
    descricao: "Rola até o elemento da `ref` ficar visível.",
    esquema: z.object({ ref, aba }),
  },
  {
    nome: "fill_form",
    descricao: "Preenche vários campos: texto (valor string), select (texto ou valor da opção) e checkbox (true/false).",
    esquema: z.object({
      campos: z.array(z.object({ ref, valor: z.union([z.string(), z.boolean()]) })).min(1),
      aba,
    }),
  },
  {
    nome: "drag",
    descricao: "Arrasta de um elemento ou ponto (`de`) até outro (`para`). Cada um é {ref} ou {x, y}.",
    esquema: z.object({ de: alvo, para: alvo, aba }),
  },
  // ── diagnóstico ──
  {
    nome: "console_messages",
    descricao: "Mensagens do console da aba, filtráveis por `nivel` e por `padrao` de texto.",
    esquema: z.object({
      nivel: z.enum(["log", "info", "warn", "error", "debug"]).optional(),
      padrao: z.string().optional(),
      limite: z.number().int().positive().optional(),
      aba,
    }),
  },
  {
    nome: "network_requests",
    descricao:
      "Lista as requisições de rede da aba (id, URL, método, status), filtráveis por `padraoUrl`. " +
      "Com `id`, devolve o corpo da resposta daquela requisição.",
    esquema: z.object({
      id: z.string().optional(),
      padraoUrl: z.string().optional(),
      limite: z.number().int().positive().optional(),
      aba,
    }),
  },
  {
    nome: "evaluate_js",
    descricao: "Executa JavaScript na página e devolve o resultado em JSON (promessas são aguardadas).",
    esquema: z.object({ codigo: z.string().min(1), aba }),
  },
];
