# 0002 — Ligar servidor MCP e extensão por WebSocket local e controlar abas via chrome.debugger

Status: aceita
Data: 2026-12-06
Afeta: todos os módulos

## Contexto
Clientes MCP (o Claude Code) iniciam o servidor como um processo local e falam com ele por stdio.
Uma extensão de navegador não pode ser esse processo. Por isso são necessárias duas partes e um
canal entre elas. Além disso, a extensão precisa tirar screenshots, gerar cliques e teclas que o site
trate como do usuário, e ler a árvore de acessibilidade, o console e a rede.

## Decisão
- O servidor MCP (Node) é iniciado pelo Claude Code via stdio e abre um servidor WebSocket só em
  `127.0.0.1`. A extensão se conecta a ele como cliente, autenticada por um token de pareamento.
- A extensão controla as abas pelo `chrome.debugger` (Chrome DevTools Protocol), usando content
  scripts só onde o CDP não for necessário.
- A IA só controla abas de um grupo de abas dedicado, criado pela extensão.

## Alternativas consideradas
- Native messaging: é o navegador que inicia o processo host, enquanto o Claude Code inicia o dele;
  ainda faltaria um canal entre os dois. Também exige registrar o host no registro do Windows.
- Só content scripts: eventos sintéticos (`isTrusted = false`), sem screenshot de página inteira,
  sem acesso a console e rede.
- Acesso a qualquer aba aberta: mistura as abas pessoais do usuário com as da IA.

## Consequências
- (+) Mesma arquitetura usada pelo Playwright MCP (modo extensão) e pelo Browser MCP.
- (+) O CDP dá screenshots, entrada confiável, árvore de acessibilidade, console e rede.
- (−) O Edge mostra a faixa "sendo depurado" nas abas controladas.
- (−) A porta local precisa de proteção: bind só em loopback e token obrigatório.

## Como verificar
Evals dos módulos que forem criados (conexão, pareamento e grupo dedicado de abas).
