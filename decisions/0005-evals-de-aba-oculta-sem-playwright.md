# 0005 — Evals que precisam de aba oculta abrem o Edge sem o Playwright

Status: aceita
Data: 2026-12-14
Afeta: spec/acoes.md B13

## Contexto
A tool `scroll` travava até o tempo limite quando a aba alvo não estava visível (em segundo plano ou com
a janela minimizada ou encoberta): no Edge de verdade, o evento de roda enviado pelo CDP só é confirmado
quando a página está sendo desenhada. Para provar a correção, o eval precisa de uma página oculta.

No ambiente da ADR 0003 isso é impossível: o Playwright liga `Emulation.setFocusEmulationEnabled` em toda
página a que se conecta, e com isso `document.visibilityState` fica sempre `visible`. Testado em
2026-12-14: headless e headful, janela minimizada, aba em segundo plano, sem as flags de segundo plano do
Playwright e também abrindo o Edge direto e conectando o Playwright depois (`connectOverCDP`). Com CDP
puro, sem o Playwright, a aba em segundo plano fica `hidden` e a roda trava, inclusive em headless.

## Decisão
Os evals que dependem de página oculta abrem o Edge instalado como processo próprio
(`--remote-debugging-port`, perfil temporário, headless), sem o Playwright, e falam com ele por CDP puro
(WebSocket): carregam a extensão com `Extensions.loadUnpacked` (como na ADR 0003), configuram porta e
token pelo service worker e leem o estado das páginas com `Runtime.evaluate`. Os demais evals continuam
no ambiente da ADR 0003.

## Alternativas consideradas
- Item sem eval, com verificação manual: nada impediria a regressão; o gate só mostraria um aviso.
- Eval que força `document.visibilityState = "hidden"` na página: testaria só o desvio da implementação,
  não o travamento, e prenderia o eval a um detalhe interno.
- Trocar todo o ambiente de evals para CDP puro: muito código de suporte para ganhar só este caso.

## Consequências
- (+) O bug real é reproduzido e fica protegido, também no CI (headless).
- (−) Um segundo jeito de montar o navegador em `evals/_support`, com um cliente CDP mínimo próprio.
- (−) Precisa achar o executável do Edge sem a ajuda do Playwright (caminhos conhecidos ou `CUE_EDGE`).

## Como verificar
`evals/acoes/aba-oculta.browser.eval.ts`, usando `evals/_support/edge-sem-playwright.ts`.
