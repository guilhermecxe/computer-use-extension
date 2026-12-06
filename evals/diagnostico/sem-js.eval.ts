// CUE_SEM_JS=1 desliga evaluate_js (não precisa de navegador).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { covers } from "../_support/covers.ts";
import { iniciarServidor, type Servidor } from "../_support/ambiente.ts";

describe("evaluate_js desligada", () => {
  let servidor: Servidor;
  beforeAll(async () => { servidor = await iniciarServidor({ env: { CUE_SEM_JS: "1" } }); });
  afterAll(async () => { await servidor?.encerrar(); });

  it("não é anunciada e, se chamada, responde com erro", async () => {
    covers("B6");
    const { tools } = await servidor.cliente.listTools();
    const nomes = tools.map((t) => t.name);
    expect(nomes).not.toContain("evaluate_js");
    expect(nomes).toContain("get_text");
    const resultado = await servidor.chamar("evaluate_js", { codigo: "1 + 1" }).then(
      (r) => (r.isError ? "erro" : "executou"),
      () => "erro",
    );
    expect(resultado).toBe("erro");
  });
});
