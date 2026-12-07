// Evals de várias instâncias do servidor compartilhando a mesma extensão (ADR 0004).
import { afterEach, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import {
  dados, esperar, esperarConexao, iniciarNavegador, iniciarServidor, novoToken, portaLivre,
  servirPaginas, texto, type Servidor,
} from "../_support/ambiente.ts";

const limpar: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (limpar.length) await limpar.pop()!().catch(() => {});
});

/** Inicia uma instância e registra para encerrar no fim do teste. */
async function instancia(porta: number, token: string): Promise<Servidor> {
  const s = await iniciarServidor({ porta, token });
  limpar.push(s.encerrar);
  return s;
}

describe("várias instâncias do servidor", () => {
  it("funcionam ao mesmo tempo, todas pela mesma extensão", async () => {
    covers("B11");
    const paginas = await servirPaginas();
    limpar.push(paginas.encerrar);
    const porta = await portaLivre();
    const token = novoToken();
    const a = await instancia(porta, token);
    const b = await instancia(porta, token);
    const c = await instancia(porta, token);
    const nav = await iniciarNavegador(porta, token);
    limpar.push(nav.encerrar);
    for (const s of [a, b, c]) await esperarConexao(s);

    // O que uma instância faz, as outras enxergam (é o mesmo navegador).
    const aba = dados(await b.chamar("tab_create", { url: paginas.url("simples.html?b11") }));
    const abasVistasPorA = dados(await a.chamar("tabs_list")).abas as Array<{ id: number }>;
    expect(abasVistasPorA.map((x) => x.id)).toContain(aba.id);

    // Chamadas simultâneas de instâncias diferentes recebem cada uma a sua resposta.
    const outra = dados(await c.chamar("tab_create", { url: paginas.url("segunda.html?b11") }));
    const [ta, tc] = await Promise.all([
      a.chamar("get_text", { aba: aba.id }),
      c.chamar("get_text", { aba: outra.id }),
    ]);
    expect(dados(ta).texto).toContain("Texto de exemplo");
    expect(dados(tc).texto).toContain("Conteúdo da segunda página");
  });

  it("quando a instância que ocupa a porta termina, as outras continuam em até 5 s", async () => {
    covers("B12", "Q2");
    const porta = await portaLivre();
    const token = novoToken();
    const primeira = await iniciarServidor({ porta, token }); // a primeira ocupa a porta
    const segunda = await instancia(porta, token);
    const terceira = await instancia(porta, token);
    const nav = await iniciarNavegador(porta, token);
    limpar.push(nav.encerrar);
    for (const s of [primeira, segunda, terceira]) await esperarConexao(s);

    await primeira.encerrar();
    const inicio = Date.now();
    await esperar(async () => !(await segunda.chamar("tabs_list")).isError, 5000, "segunda instância voltar");
    await esperar(async () => !(await terceira.chamar("tabs_list")).isError, Math.max(500, 5000 - (Date.now() - inicio)), "terceira instância voltar");
  });

  it("instância com token diferente não usa o navegador pelas outras", async () => {
    covers("I3");
    const porta = await portaLivre();
    const token = novoToken();
    const certa = await instancia(porta, token);
    const nav = await iniciarNavegador(porta, token);
    limpar.push(nav.encerrar);
    await esperarConexao(certa);

    const intrusa = await instancia(porta, novoToken());
    await new Promise((r) => setTimeout(r, 2000));
    const r = await intrusa.chamar("tabs_list");
    expect(r.isError).toBe(true);
    expect(texto(r).length).toBeGreaterThan(0);
    expect((await certa.chamar("tabs_list")).isError).toBeFalsy();
  });
});
