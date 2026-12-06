# Abas (grupo dedicado)

## Intenção
Separar as abas que a IA controla das abas pessoais do usuário: a IA só enxerga e mexe nas abas de
um grupo de abas próprio, e sempre sabe qual é a aba alvo das próximas ações.

## Comportamentos
- B1: `tab_create` abre uma aba nova dentro do grupo dedicado (na URL pedida, ou em branco), torna-a a aba alvo e devolve seu id.
- B2: `tabs_list` lista só as abas do grupo dedicado, com id, URL, título e qual é a aba alvo.
- B3: `tab_select` torna uma aba do grupo a aba alvo; as tools seguintes sem `aba` agem sobre ela.
- B4: `tab_close` fecha uma aba do grupo; se era a aba alvo, nenhuma aba fica como alvo.
- B5: Uma tool de página chamada sem aba alvo cria uma aba no grupo e age sobre ela.
- B6: O grupo dedicado tem um nome que o identifica para o usuário ("Claude").

## Invariantes (nunca podem quebrar)
- I1: Nenhuma tool age sobre uma aba fora do grupo dedicado: com o id de uma aba do usuário, a tool responde com erro e a aba continua como estava (mesma URL, aberta).
- I2: Abas fora do grupo nunca aparecem em `tabs_list`.

## Qualidade

## Fora de escopo
- Mover abas do usuário para o grupo (o usuário pode arrastar manualmente; a extensão não faz).
- Janelas anônimas (InPrivate).

## Implementação
- src/extension/abas.ts
- src/extension/ferramentas.ts (tabs_*)

## Interface pública
- `tabs_list {}` → `{ abas: [{ id: number, url: string, titulo: string, alvo: boolean }] }`
- `tab_create { url?: string }` → `{ id, url, titulo }`
- `tab_select { id: number }` → `{ id, url, titulo }`
- `tab_close { id: number }` → `{ fechada: number }`

## Removidos

## Referências
- Decisões: [[0002]]
- Evals: evals/abas/
