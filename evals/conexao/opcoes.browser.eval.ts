// Evals da tela de configuração da extensão (opcoes.html).
import type { Page } from "playwright";
import { afterEach, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import { esperar, iniciarNavegador, iniciarServidor, novoToken, type Navegador, type Servidor } from "../_support/ambiente.ts";

const limpar: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (limpar.length) await limpar.pop()!().catch(() => {});
});

async function abrirOpcoes(nav: Navegador): Promise<Page> {
  const pagina = await nav.contexto.newPage();
  await pagina.goto(`chrome-extension://${nav.idExtensao}/opcoes.html`);
  return pagina;
}

async function salvar(pagina: Page, porta: number, token: string): Promise<void> {
  await pagina.getByLabel("Porta").fill(String(porta));
  await pagina.getByLabel("Token").fill(token);
  await pagina.getByRole("button", { name: "Salvar" }).click();
}

const estado = (pagina: Page) => pagina.getByRole("status");

describe("tela de configuração", () => {
  it("salvar porta e token conecta a extensão, sem recarregar", async () => {
    covers("B8");
    const servidor: Servidor = await iniciarServidor();
    limpar.push(servidor.encerrar);
    const nav = await iniciarNavegador();
    limpar.push(nav.encerrar);
    expect((await servidor.chamar("tabs_list")).isError).toBe(true);

    const pagina = await abrirOpcoes(nav);
    await salvar(pagina, servidor.porta, servidor.token);
    await esperar(async () => !(await servidor.chamar("tabs_list")).isError, 5000, "extensão conectar depois de salvar");
  });

  it("mostra o estado da conexão e o atualiza sozinha", async () => {
    covers("B9");
    const nav = await iniciarNavegador();
    limpar.push(nav.encerrar);
    const pagina = await abrirOpcoes(nav);
    await expect.poll(() => estado(pagina).textContent(), { timeout: 5000 }).toContain("Não configurada");

    // Token errado: o servidor recusa.
    const servidor = await iniciarServidor();
    limpar.push(servidor.encerrar);
    await salvar(pagina, servidor.porta, novoToken());
    await expect.poll(() => estado(pagina).textContent(), { timeout: 5000 }).toContain("Token recusado");

    // Token certo: conecta.
    await salvar(pagina, servidor.porta, servidor.token);
    await expect.poll(() => estado(pagina).textContent(), { timeout: 5000 }).toContain("Conectada");

    // Servidor encerra: desconectada.
    await servidor.encerrar();
    await expect.poll(() => estado(pagina).textContent(), { timeout: 5000 }).toContain("Desconectada");
  });

  it("mostra a configuração salva, com o token oculto", async () => {
    covers("B10");
    const token = novoToken();
    const nav = await iniciarNavegador(23456, token);
    limpar.push(nav.encerrar);
    const pagina = await abrirOpcoes(nav);
    await expect.poll(() => pagina.getByLabel("Porta").inputValue(), { timeout: 5000 }).toBe("23456");
    expect(await pagina.getByLabel("Token").inputValue()).toBe(token);
    expect(await pagina.getByLabel("Token").getAttribute("type")).toBe("password");
  });

  it("a tela é a mesma do ícone e das opções da extensão", async () => {
    covers("B8");
    const nav = await iniciarNavegador();
    limpar.push(nav.encerrar);
    const manifesto = await nav.extensao.evaluate(() => chrome.runtime.getManifest());
    expect(manifesto.action?.default_popup).toBe("opcoes.html");
    expect(manifesto.options_ui?.page ?? (manifesto as any).options_page).toBe("opcoes.html");
  });
});
