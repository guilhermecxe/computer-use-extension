import { timingSafeEqual } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import {
  CODIGO_SUBSTITUIDA, CODIGO_TOKEN_INVALIDO,
  type MensagemDaExtensao, type MensagemDoServidor, type Resposta,
} from "../shared/protocolo.ts";

const PRAZO_OLA_MS = 3000;
const INTERVALO_PING_MS = 20_000;

export class ExtensaoDesconectada extends Error {
  constructor() {
    super(
      "A extensão do Edge não está conectada ao servidor. Abra o Edge com a extensão instalada e " +
        "confira se a porta e o token configurados nela são os mesmos do servidor (CUE_PORTA, CUE_TOKEN).",
    );
  }
}

type Pendente = { resolver(r: Resposta): void; rejeitar(e: Error): void; limite: NodeJS.Timeout };

/** Canal local com a extensão: só loopback, só com o token certo, uma extensão por vez. */
export class Ponte {
  private extensao: WebSocket | null = null;
  private proximoId = 1;
  private pendentes = new Map<number, Pendente>();
  private servidor: WebSocketServer | null = null;
  private ping: NodeJS.Timeout | null = null;

  constructor(private readonly porta: number, private readonly token: string) {}

  get conectada(): boolean {
    return this.extensao !== null;
  }

  /** Abre o canal em 127.0.0.1, tentando de novo por alguns segundos se a porta ainda estiver ocupada. */
  async abrir(prazoMs = 10_000): Promise<void> {
    const fim = Date.now() + prazoMs;
    for (;;) {
      try {
        this.servidor = await this.escutar();
        break;
      } catch (e: any) {
        if (e?.code !== "EADDRINUSE" || Date.now() > fim) throw e;
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    this.ping = setInterval(() => this.enviar({ tipo: "ping" }), INTERVALO_PING_MS);
    this.ping.unref();
  }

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
    let autenticada = false;
    const prazo = setTimeout(() => ws.close(CODIGO_TOKEN_INVALIDO, "sem token"), PRAZO_OLA_MS);

    ws.on("message", (bruto) => {
      let msg: MensagemDaExtensao;
      try {
        msg = JSON.parse(String(bruto));
      } catch {
        return;
      }
      if (!autenticada) {
        clearTimeout(prazo);
        if (msg.tipo !== "ola" || !this.tokenValido(msg.token)) {
          ws.close(CODIGO_TOKEN_INVALIDO, "token inválido");
          return;
        }
        autenticada = true;
        this.extensao?.close(CODIGO_SUBSTITUIDA, "substituída por outra conexão");
        this.extensao = ws;
        ws.send(JSON.stringify({ tipo: "bem-vindo" } satisfies MensagemDoServidor));
        return;
      }
      if (msg.tipo === "resposta") {
        const p = this.pendentes.get(msg.id);
        if (!p) return;
        this.pendentes.delete(msg.id);
        clearTimeout(p.limite);
        p.resolver(msg);
      }
    });

    ws.on("close", () => {
      clearTimeout(prazo);
      if (this.extensao !== ws) return;
      this.extensao = null;
      for (const [id, p] of this.pendentes) {
        clearTimeout(p.limite);
        p.rejeitar(new ExtensaoDesconectada());
        this.pendentes.delete(id);
      }
    });
    ws.on("error", () => {});
  }

  private enviar(msg: MensagemDoServidor): void {
    this.extensao?.send(JSON.stringify(msg));
  }

  /** Repassa uma tool à extensão e espera a resposta, no máximo `timeoutMs`. */
  chamar(tool: string, args: Record<string, unknown>, timeoutMs: number): Promise<Resposta> {
    if (!this.extensao) return Promise.reject(new ExtensaoDesconectada());
    const id = this.proximoId++;
    return new Promise((resolver, rejeitar) => {
      const limite = setTimeout(() => {
        this.pendentes.delete(id);
        rejeitar(new Error(`A tool ${tool} passou do tempo limite de ${timeoutMs} ms sem resposta do navegador.`));
      }, timeoutMs);
      this.pendentes.set(id, { resolver, rejeitar, limite });
      this.enviar({ tipo: "pedido", id, tool, args });
    });
  }

  async fechar(): Promise<void> {
    if (this.ping) clearInterval(this.ping);
    this.extensao?.close();
    await new Promise<void>((r) => (this.servidor ? this.servidor.close(() => r()) : r()));
  }
}
