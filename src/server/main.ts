/**
 * Servidor MCP local: o Claude Code o inicia via stdio; ele repassa as tools à extensão do Edge
 * por WebSocket em 127.0.0.1 (ADR 0002).
 */
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { PORTA_PADRAO } from "../shared/protocolo.ts";
import { FERRAMENTAS } from "./ferramentas.ts";
import { Ponte } from "./ponte.ts";

function erro(texto: string) {
  return { content: [{ type: "text" as const, text: texto }], isError: true };
}

async function main(): Promise<void> {
  const token = process.env.CUE_TOKEN?.trim();
  if (!token) {
    process.stderr.write(
      "CUE_TOKEN não configurado: defina o token de pareamento (o mesmo configurado na extensão) " +
        "na variável de ambiente CUE_TOKEN.\n",
    );
    process.exit(1);
  }
  const porta = Number(process.env.CUE_PORTA || PORTA_PADRAO);
  const timeoutMs = Number(process.env.CUE_TIMEOUT_MS || 30_000);
  const semJs = process.env.CUE_SEM_JS === "1";

  const ponte = new Ponte(porta, token);
  await ponte.abrir();

  const servidor = new McpServer({ name: "edge-computer-use", version: "0.1.0" });
  for (const f of FERRAMENTAS) {
    if (semJs && f.nome === "evaluate_js") continue;
    servidor.registerTool(f.nome, { description: f.descricao, inputSchema: f.esquema }, async (args: any) => {
      try {
        const limite = timeoutMs + (f.tempoExtraMs?.(args) ?? 0);
        const r = await ponte.chamar(f.nome, args, limite);
        if (!r.ok) return erro(r.erro);
        const content: any[] = [];
        if (r.imagem) content.push({ type: "image", data: r.imagem.data, mimeType: r.imagem.mimeType });
        const texto = r.texto ?? (r.dados ? JSON.stringify(r.dados, null, 2) : "ok");
        content.push({ type: "text", text: texto });
        return r.dados ? { content, structuredContent: r.dados } : { content };
      } catch (e) {
        return erro(e instanceof Error ? e.message : String(e));
      }
    });
  }

  await servidor.connect(new StdioServerTransport());

  // Quando o cliente MCP fecha o stdin, o servidor termina (e libera a porta).
  const encerrar = async () => {
    await ponte.fechar().catch(() => {});
    process.exit(0);
  };
  process.stdin.on("end", encerrar);
  process.stdin.on("close", encerrar);
  process.on("SIGTERM", encerrar);
  process.on("SIGINT", encerrar);
}

main().catch((e) => {
  process.stderr.write(`Falha ao iniciar o servidor: ${e instanceof Error ? e.message : e}\n`);
  process.exit(1);
});
