# Diagnóstico

## Intenção
Dar à IA o que um desenvolvedor veria no DevTools: mensagens do console, requisições de rede e a
possibilidade de executar JavaScript na página.

## Comportamentos
- B1: `console_messages` devolve as mensagens de console da aba desde que ela passou a ser controlada, com nível e texto, filtráveis por nível e por padrão de texto.
- B2: `network_requests` lista as requisições da aba com id, URL, método e status, filtráveis por padrão de URL.
- B3: `network_requests` com `id` devolve o corpo da resposta daquela requisição.
- B4: `evaluate_js` executa o código na página e devolve o resultado serializado em JSON, aguardando promessas.
- B5: Uma exceção no código de `evaluate_js` gera erro com a mensagem da exceção.
- B6: Com `CUE_SEM_JS=1`, `evaluate_js` não é anunciada e, se chamada, responde com erro.

## Invariantes (nunca podem quebrar)

## Qualidade

## Fora de escopo
- Interceptar ou alterar requisições.
- Métricas de performance.

## Implementação
- src/extension/ferramentas.ts (console_messages, network_requests, evaluate_js)
- src/extension/cdp.ts

## Interface pública
- `console_messages { nivel?: "log" | "info" | "warn" | "error" | "debug", padrao?: string, limite?: number, aba? }` → `{ mensagens: [{ nivel, texto }] }`
- `network_requests { padraoUrl?: string, limite?: number, aba? }` → `{ requisicoes: [{ id, url, metodo, status }] }`
- `network_requests { id: string, aba? }` → `{ corpo: string, tipo: string }`
- `evaluate_js { codigo: string, aba? }` → `{ resultado: unknown }`

## Removidos

## Referências
- Decisões: [[0002]]
- Evals: evals/diagnostico/
