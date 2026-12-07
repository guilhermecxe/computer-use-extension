/**
 * Protocolo entre o servidor MCP (Node) e a extensão (service worker), sobre WebSocket em 127.0.0.1.
 *
 * 1. A extensão conecta e envia `Ola` com o token de pareamento.
 * 2. O servidor responde `BemVindo` ou fecha a conexão com o código CODIGO_TOKEN_INVALIDO.
 * 3. O servidor envia `Pedido`s; a extensão responde com `Resposta` de mesmo `id`.
 * 4. O servidor envia `Ping` periodicamente; a extensão responde `Pong` (mantém o service worker vivo).
 *
 * Várias instâncias do servidor (ADR 0004): a que abre a porta é a central. As outras conectam nela
 * como satélites: enviam `OlaServidor` com o token, recebem `BemVindo` e mandam `Pedido`s, que a
 * central repassa à extensão e cujas `Resposta`s devolve com o id original.
 */

export const PORTA_PADRAO = 17321;
export const CODIGO_TOKEN_INVALIDO = 4001;
export const CODIGO_SUBSTITUIDA = 4002;

export interface Ola { tipo: "ola"; token: string }
export interface OlaServidor { tipo: "ola-servidor"; token: string }
export interface BemVindo { tipo: "bem-vindo" }
export interface Ping { tipo: "ping" }
export interface Pong { tipo: "pong" }

export interface Pedido {
  tipo: "pedido";
  id: number;
  tool: string;
  args: Record<string, unknown>;
}

export interface Imagem { data: string; mimeType: string }

export type Resposta =
  | { tipo: "resposta"; id: number; ok: true; dados?: Record<string, unknown>; texto?: string; imagem?: Imagem }
  | { tipo: "resposta"; id: number; ok: false; erro: string };

export type MensagemDoServidor = BemVindo | Ping | Pedido;
export type MensagemDaExtensao = Ola | Pong | Resposta;
/** Tudo o que a central pode receber: da extensão ou de uma instância satélite. */
export type MensagemParaCentral = MensagemDaExtensao | OlaServidor | Pedido;
/** Tudo o que uma satélite pode receber da central. */
export type MensagemParaSatelite = BemVindo | Resposta;
