# 0004 — Várias instâncias do servidor compartilham a extensão por uma instância central

Status: aceita
Data: 2026-12-06
Afeta: spec/conexao.md B11, B12, I3, Q2

## Contexto
O Claude Desktop inicia o servidor MCP mais de uma vez ao mesmo tempo: uma instância para o chat e
outra para as sessões Cowork/Code. Cada sessão do Claude Code com o servidor no `.mcp.json` inicia mais
uma. Pela ADR 0002 cada instância abria a porta da extensão; a segunda encontrava a porta ocupada
(`EADDRINUSE`) e terminava, aparecendo como "Falhou" no Claude Desktop.

## Decisão
A primeira instância que consegue abrir a porta vira a **central**: é a ela que a extensão se conecta.
As instâncias seguintes, ao encontrar a porta ocupada, conectam-se à central pela mesma porta, com o
mesmo token, e repassam por ela os pedidos à extensão. Quando a central termina, uma das demais assume
a porta e a extensão se reconecta a ela, como já faz quando o servidor reinicia.

## Alternativas consideradas
- Cada instância numa porta de uma faixa, com a extensão conectada a todas: a extensão passaria a
  tentar várias portas o tempo todo e a configuração de porta deixaria de ser um número só.
- Um processo separado (daemon) que fica no ar independente dos clientes: resolve o compartilhamento,
  mas exige gerenciar o ciclo de vida de um processo solto no Windows (quem inicia, quem encerra).
- Manter uma instância por vez: o Claude Desktop sempre mostraria uma delas como "Falhou".

## Consequências
- (+) A extensão continua com uma conexão e uma porta; a tela de configuração não muda.
- (+) Chat, Cowork e sessões do Claude Code usam o navegador ao mesmo tempo.
- (−) A aba alvo é uma só para todas as instâncias: dois clientes usando o navegador ao mesmo tempo
  disputam a mesma aba alvo (podem passar `aba` explicitamente para evitar).
- (−) Durante a troca de central, as chamadas falham por alguns segundos.

## Como verificar
Evals de spec/conexao.md B11, B12, I3 e Q2 (evals/conexao/instancias.browser.eval.ts).
