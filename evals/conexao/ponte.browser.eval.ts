// Evals da ponte servidor ↔ extensão, com navegador real (ADR 0003).
import { afterEach, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import {
  dados, esperar, esperarConexao, iniciarAmbiente, iniciarNavegador, iniciarServidor, novoToken,
  servirPaginas, texto, type Ambiente, type Navegador, type Paginas, type Servidor,
} from "../_support/ambiente.ts";

const limpar: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (limpar.length) await limpar.pop()!().catch(() => {});
});

describe("ponte com a extensão", () => {
  it("com a extensão pareada, as tools funcionam de ponta a ponta", async () => {
    covers("B2");
    const amb: Ambiente = await iniciarAmbiente();
    limpar.push(amb.encerrar);
    const aba = dados(await amb.chamar("tab_create", { url: amb.paginas.url("simples.html") }));
    expect(typeof aba.id).toBe("number");
    expect(aba.titulo).toBe("Simples");
  });

  it("extensão com token errado não controla nada", async () => {
    covers("B4");
    const servidor: Servidor = await iniciarServidor();
    limpar.push(servidor.encerrar);
    const nav: Navegador = await iniciarNavegador(servidor.porta, novoToken());
    limpar.push(nav.encerrar);
    await new Promise((r) => setTimeout(r, 6000));
    const r = await servidor.chamar("tabs_list");
    expect(r.isError).toBe(true);
    expect(texto(r)).toMatch(/conectad/i);
  });

  it("a extensão se reconecta sozinha, em até 5 s, quando o servidor reinicia", async () => {
    covers("B5", "Q1");
    const paginas: Paginas = await servirPaginas();
    limpar.push(paginas.encerrar);
    const primeiro = await iniciarServidor();
    const nav = await iniciarNavegador(primeiro.porta, primeiro.token);
    limpar.push(nav.encerrar);
    await esperarConexao(primeiro);
    await primeiro.encerrar();

    const segundo = await iniciarServidor({ porta: primeiro.porta, token: primeiro.token });
    limpar.push(segundo.encerrar);
    await esperar(async () => !(await segundo.chamar("tabs_list")).isError, 5000, "reconexão em até 5 s");
  });

  it("toda chamada termina dentro do tempo limite, mesmo sem resposta da página", async () => {
    covers("I2");
    const amb = await iniciarAmbiente({ env: { CUE_TIMEOUT_MS: "2000" } });
    limpar.push(amb.encerrar);
    dados(await amb.chamar("tab_create", { url: amb.paginas.url("simples.html") }));
    const inicio = Date.now();
    const r = await amb.chamar("evaluate_js", { codigo: "new Promise(() => {})" });
    expect(r.isError).toBe(true);
    expect(Date.now() - inicio).toBeLessThan(4000);
  });
});
