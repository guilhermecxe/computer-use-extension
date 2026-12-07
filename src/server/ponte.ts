import { timingSafeEqual } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import {
  CODIGO_SUBSTITUIDA, CODIGO_TOKEN_INVALIDO,
  type MensagemDoServidor, type MensagemParaCentral, type MensagemParaSatelite, type Pedido, type Resposta,
} from "../shared/protocolo.ts";

const PRAZO_OLA_MS = 3000;
const INTERVALO_PING_MS = 20_000;
const ESPERA_ENTRE_TENTATIVAS_MS = 200;
const ESPERA_TOKEN_RECUSADO_MS = 2000;
const VALIDADE_ENCAMINHADO_MS = 10 * 60_000;

export class ExtensaoDesconectada extends Error {
  constructor() {
    super(
      "A extensão do Edge não está conectada ao servidor. Abra o Edge com a extensão instalada e " +
        "confira se a porta e o token configurados nela são os mesmos do servidor (CUE_PORTA, CUE_TOKEN).",
    );
  }
}

type Pendente = { resolver(r: Resposta): void; rejeitar(e: Error): void; limite: NodeJS.Timeout };
type Encaminhado = { origem: WebSocket; idOrigem: number; limite: NodeJS.Timeout };

/**
 * Canal local com a extensão (ADR 0002 e 0004).
 *
 * - Central: a instância que abriu a porta em 127.0.0.1. A extensão conecta nela; outras instâncias
 *   (satélites) também, e a central repassa os pedidos delas à extensão.
 * - Satélite: instância que encontrou a porta ocupada. Repassa seus pedidos pela central; se a central
 *   cair, tenta assumir a porta (ou se junta a quem assumiu).
 * Tanto a extensão quanto as satélites precisam apresentar o token.
 */
export class Ponte {
  private papel: "central" | "satelite" | "recusada" | "nenhum" = "nenhum";
  private fechada = false;
  private proximoId = 1;
  private pendentes = new Map<number, Pendente>();

  // papel central
  private servidor: WebSocketServer | null = null;
  private extensao: WebSocket | null = null;
  private satelites = new Set<WebSocket>();
  private encaminhados = new Map<number, Encaminhado>();
  private ping: NodeJS.Timeout | null = null;

  // papel satélite
  private central: WebSocket | null = null;

  constructor(private readonly porta: number, private readonly token: string) {}

  /** Assume a porta ou se junta à instância que já a ocupa. */
  async abrir(): Promise<void> {
    await this.assumirOuJuntar();
  }

  private async assumirOuJuntar(): Promise<void> {
    while (!this.fechada) {
      try {
        this.servidor = await this.escutar();
        this.papel = "central";
        this.ping = setInterval(() => this.enviarExtensao({ tipo: "ping" }), INTERVALO_PING_MS);
        this.ping.unref();
        return;
      } catch (e: any) {
        if (e?.code !== "EADDRINUSE") throw e;
      }
      if (await this.juntar()) return;
      await esperar(ESPERA_ENTRE_TENTATIVAS_MS + Math.random() * 300);
    }
  }

  // ── central ─────────────────────────────────────────────────────────────────

  private escutar(): Promise<WebSocketServer> {
    return new Promise((resolve, reject) => {
      const wss = new WebSocketServer({ host: "127.0.0.1", port: this.porta });
      wss.once("listening", () => {
        wss.on("error", (e) => process.stderr.write(`[ponte] erro: ${e}\n`));
        resolve(wss);
      });
      wss.once("error", reject);
      wss.on("connection", (ws) => this.receberConexao(ws));
    });
  }

  private tokenValido(recebido: unknown): boolean {
    if (typeof recebido !== "string") return false;
    const a = Buffer.from(recebido);
    const b = Buffer.from(this.token);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private receberConexao(ws: WebSocket): void {
    let tipo: "extensao" | "satelite" | null = null;
    const prazo = setTimeout(() => ws.close(CODIGO_TOKEN_INVALIDO, "sem token"), PRAZO_OLA_MS);

    ws.on("message", (bruto) => {
      let msg: MensagemParaCentral;
      try {
        msg = JSON.parse(String(bruto));
      } catch {
        return;
      }
      if (tipo === null) {
        clearTimeout(prazo);
        if ((msg.tipo !== "ola" && msg.tipo !== "ola-servidor") || !this.tokenValido(msg.token)) {
          ws.close(CODIGO_TOKEN_INVALIDO, "token inválido");
          return;
        }
        if (msg.tipo === "ola") {
          tipo = "extensao";
          this.extensao?.close(CODIGO_SUBSTITUIDA, "substituída por outra conexão");
          this.extensao = ws;
        } else {
          tipo = "satelite";
          this.satelites.add(ws);
        }
        ws.send(JSON.stringify({ tipo: "bem-vindo" } satisfies MensagemDoServidor));
        return;
      }
      if (tipo === "extensao" && msg.tipo === "resposta") this.receberResposta(msg);
      else if (tipo === "satelite" && msg.tipo === "pedido") this.encaminhar(ws, msg);
    });

    ws.on("close", () => {
      clearTimeout(prazo);
      if (tipo === "satelite") {
        this.satelites.delete(ws);
        for (const [id, e] of this.encaminhados)
          if (e.origem === ws) {
            clearTimeout(e.limite);
            this.encaminhados.delete(id);
          }
      }
      if (tipo === "extensao" && this.extensao === ws) {
        this.extensao = null;
        this.falharTodos();
      }
    });
    ws.on("error", () => {});
  }

  /** Resposta da extensão: para uma chamada desta instância ou de uma satélite. */
  private receberResposta(r: Resposta): void {
    const local = this.pendentes.get(r.id);
    if (local) {
      this.pendentes.delete(r.id);
      clearTimeout(local.limite);
      local.resolver(r);
      return;
    }
    const enc = this.encaminhados.get(r.id);
    if (!enc) return;
    this.encaminhados.delete(r.id);
    clearTimeout(enc.limite);
    enviarPara(enc.origem, { ...r, id: enc.idOrigem });
  }

  private encaminhar(origem: WebSocket, pedido: Pedido): void {
    if (!this.extensao) {
      enviarPara(origem, { tipo: "resposta", id: pedido.id, ok: false, erro: new ExtensaoDesconectada().message });
      return;
    }
    const id = this.proximoId++;
    const limite = setTimeout(() => this.encaminhados.delete(id), VALIDADE_ENCAMINHADO_MS);
    limite.unref();
    this.encaminhados.set(id, { origem, idOrigem: pedido.id, limite });
    this.enviarExtensao({ ...pedido, id });
  }

  private enviarExtensao(msg: MensagemDoServidor): void {
    if (this.extensao) enviarPara(this.extensao, msg);
  }

  /** A extensão caiu: falha as chamadas locais e as das satélites. */
  private falharTodos(): void {
    for (const [id, p] of this.pendentes) {
      clearTimeout(p.limite);
      p.rejeitar(new ExtensaoDesconectada());
      this.pendentes.delete(id);
    }
    for (const [id, e] of this.encaminhados) {
      clearTimeout(e.limite);
      enviarPara(e.origem, { tipo: "resposta", id: e.idOrigem, ok: false, erro: new ExtensaoDesconectada().message });
      this.encaminhados.delete(id);
    }
  }

  // ── satélite ────────────────────────────────────────────────────────────────

  /**
   * Conecta à central. Devolve true se ficou ligada a ela (aceita, ou recusada por token, caso em que
   * tenta de novo mais tarde); false se não conseguiu falar com ninguém (a porta pode ter vagado).
   */
  private juntar(): Promise<boolean> {
    return new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${this.porta}`);
      let decidido = false;
      const decidir = (v: boolean) => {
        if (!decidido) {
          decidido = true;
          resolve(v);
        }
      };
      ws.on("open", () => ws.send(JSON.stringify({ tipo: "ola-servidor", token: this.token })));
      ws.on("message", (bruto) => {
        let msg: MensagemParaSatelite;
        try {
          msg = JSON.parse(String(bruto));
        } catch {
          return;
        }
        if (msg.tipo === "bem-vindo") {
          this.papel = "satelite";
          this.central = ws;
          decidir(true);
        } else if (msg.tipo === "resposta") {
          const p = this.pendentes.get(msg.id);
          if (!p) return;
          this.pendentes.delete(msg.id);
          clearTimeout(p.limite);
          p.resolver(msg);
        }
      });
      ws.on("close", (codigo) => {
        if (this.central === ws) {
          // A central caiu: falha o que estava em andamento e tenta assumir a porta.
          this.central = null;
          this.papel = "nenhum";
          this.falharTodos();
          if (!this.fechada) setTimeout(() => void this.assumirOuJuntar().catch(registrarErro), Math.random() * 300);
          return;
        }
        if (codigo === CODIGO_TOKEN_INVALIDO) {
          this.papel = "recusada";
          decidir(true);
          if (!this.fechada) setTimeout(() => void this.assumirOuJuntar().catch(registrarErro), ESPERA_TOKEN_RECUSADO_MS);
          return;
        }
        decidir(false);
      });
      ws.on("error", () => {});
    });
  }

  // ── chamadas ────────────────────────────────────────────────────────────────

  /** Repassa uma tool à extensão (direto ou pela central) e espera a resposta, no máximo `timeoutMs`. */
  chamar(tool: string, args: Record<string, unknown>, timeoutMs: number): Promise<Resposta> {
    const destino = this.papel === "central" ? this.extensao : this.papel === "satelite" ? this.central : null;
    if (!destino) {
      if (this.papel === "recusada")
        return Promise.reject(
          new Error(
            `Outra instância do servidor ocupa a porta ${this.porta} com um token diferente. ` +
              "Use o mesmo CUE_TOKEN em todas as configurações do servidor.",
          ),
        );
      return Promise.reject(new ExtensaoDesconectada());
    }
    const id = this.proximoId++;
    return new Promise((resolver, rejeitar) => {
      const limite = setTimeout(() => {
        this.pendentes.delete(id);
        rejeitar(new Error(`A tool ${tool} passou do tempo limite de ${timeoutMs} ms sem resposta do navegador.`));
      }, timeoutMs);
      this.pendentes.set(id, { resolver, rejeitar, limite });
      enviarPara(destino, { tipo: "pedido", id, tool, args });
    });
  }

  async fechar(): Promise<void> {
    this.fechada = true;
    if (this.ping) clearInterval(this.ping);
    this.central?.close();
    this.extensao?.close();
    for (const s of this.satelites) s.close();
    await new Promise<void>((r) => (this.servidor ? this.servidor.close(() => r()) : r()));
  }
}

function enviarPara(ws: WebSocket, msg: unknown): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function esperar(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function registrarErro(e: unknown): void {
  process.stderr.write(`[ponte] ${e instanceof Error ? e.message : e}\n`);
}
