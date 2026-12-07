# Conexão (servidor MCP e ponte com a extensão)

## Intenção
Permitir que o Claude Code controle o navegador: o servidor MCP local expõe as tools e as repassa à
extensão do Edge por um canal local, que só a extensão pareada pode usar.

## Comportamentos
- B1: O servidor, iniciado por um cliente MCP via stdio, anuncia todas as tools do MVP (abas, navegação, leitura, ações e diagnóstico), cada uma com descrição e esquema de argumentos.
- B2: Com a extensão conectada e pareada, as tools do navegador funcionam de ponta a ponta.
- B3: Sem extensão conectada, qualquer tool do navegador responde com erro dizendo que a extensão não está conectada, em vez de ficar esperando.
- B4: Uma extensão configurada com token errado não consegue controlar nada: as tools continuam respondendo que a extensão não está conectada.
- B5: Quando o servidor reinicia, a extensão se reconecta sozinha, sem ação do usuário.
- B6: Sem token configurado, o servidor não inicia e informa o motivo.
- B7: Argumentos inválidos numa tool resultam em erro descritivo naquela chamada; o servidor continua funcionando.
- B8: A extensão tem uma tela de configuração (aberta pelo ícone da extensão e pelas opções dela) onde o usuário informa porta e token; ao salvar, a extensão passa a usar os novos valores e conecta, sem precisar ser recarregada.
- B9: A tela de configuração mostra o estado da conexão e o atualiza sozinha: Não configurada, Conectada, Desconectada ou Token recusado.
- B10: A tela de configuração mostra a porta e o token já salvos ao ser aberta, com o token oculto por padrão.
- B11: Várias instâncias do servidor com a mesma porta e o mesmo token funcionam ao mesmo tempo (ex.: o chat e as sessões do Claude Desktop, ou várias sessões do Claude Code): nenhuma termina por encontrar a porta ocupada, e as tools de todas agem no navegador pela única extensão conectada [[0004]].
- B12: Quando a instância que ocupa a porta termina, as demais instâncias em execução continuam funcionando, sem precisar ser reiniciadas [[0004]].

## Invariantes (nunca podem quebrar)
- I1: O canal da extensão só aceita conexões pelo endereço de loopback (127.0.0.1); nunca por outras interfaces de rede da máquina.
- I2: Toda chamada de tool termina (com resultado ou erro) dentro do tempo limite configurado, mesmo que o navegador não responda.
- I3: Uma instância com token diferente não usa o navegador pelas outras instâncias: suas tools respondem com erro, e as instâncias com o token certo continuam funcionando.

## Qualidade
- Q1: Depois que o servidor volta, a extensão se reconecta em até 5 segundos.
- Q2: Depois que a instância que ocupa a porta termina, as demais voltam a funcionar em até 5 segundos.

## Fora de escopo
- Mais de uma extensão (ou navegador) conectada ao mesmo tempo (várias instâncias do servidor, sim: B11).
- Isolar a aba alvo por cliente: instâncias simultâneas compartilham a mesma aba alvo [[0004]].
- Transporte MCP por HTTP; só stdio.
- Lista de domínios bloqueados (fica para depois do MVP).

## Implementação
- src/server/main.ts
- src/server/ferramentas.ts
- src/server/ponte.ts (central e satélites, ADR 0004)
- src/extension/background.ts
- src/extension/manifest.json
- src/extension/opcoes.html
- src/extension/opcoes.ts
- src/extension/estado.ts
- build.mjs
- src/shared/protocolo.ts

## Interface pública
- Build: `npm run build` gera `dist/server/main.js` (servidor) e `dist/extension/` (extensão MV3 não empacotada, com `manifest.json`).
- Servidor: `node dist/server/main.js`, configurado por variáveis de ambiente:
  - `CUE_TOKEN` (obrigatória): token de pareamento.
  - `CUE_PORTA` (opcional, padrão 17321): porta do canal da extensão em 127.0.0.1.
  - `CUE_TIMEOUT_MS` (opcional, padrão 30000): tempo limite de cada chamada de tool.
  - `CUE_SEM_JS` (opcional): `1` desliga a tool `evaluate_js`.
- Extensão: lê a configuração de `chrome.storage.local`, chaves `porta` (número) e `token` (texto); reage a mudanças dessas chaves sem precisar ser recarregada.
- Tela de configuração: `opcoes.html` na raiz da extensão, com campos rotulados "Porta" e "Token", botão "Salvar" e um elemento com papel `status` cujo texto é o estado da conexão (Não configurada, Conectada, Desconectada, Token recusado).
- Resultado das tools: um bloco de texto para o modelo e, quando há dados, `structuredContent` com os campos documentados em cada spec. Erro = resultado com `isError: true` e mensagem em texto.
- Tools do navegador aceitam o argumento opcional `aba` (id); sem ele, agem sobre a aba alvo (ver spec/abas.md).

## Removidos

## Referências
- Decisões: [[0001]], [[0002]], [[0003]], [[0004]]
- Evals: evals/conexao/
