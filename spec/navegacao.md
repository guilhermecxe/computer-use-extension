# Navegação

## Intenção
Levar a aba alvo para onde a IA precisa e esperar a página ficar no estado certo antes de agir.

## Comportamentos
- B1: `navigate` com uma URL carrega a página e devolve a URL final (depois de redirecionamentos) e o título.
- B2: `navigate` com `acao: "voltar"` e `acao: "avancar"` percorre o histórico da aba.
- B3: `navigate` com `acao: "recarregar"` recarrega a página atual.
- B4: `navigate` para um endereço inacessível responde com erro que diz o motivo.
- B5: `wait_for` com `texto` termina assim que o texto aparece na página; se não aparecer dentro de `timeoutMs`, responde com erro.
- B6: `wait_for` com `textoSumir` termina assim que o texto deixa de aparecer na página.
- B7: `wait_for` com `segundos` espera esse tempo e termina.
- B8: `wait_for` com `elemento` termina assim que aparece um elemento que combina com a consulta, pelo nome de acessibilidade ou pelo papel (como em `find`), mesmo que o nome não seja texto visível (ex.: ícone com rótulo); devolve a ref do elemento encontrado.
- B9: `wait_for` com `elementoSumir` termina assim que nenhum elemento combina mais com a consulta.

## Invariantes (nunca podem quebrar)
- I1: Páginas internas do navegador (`edge://`, `chrome://`, `about:` exceto `about:blank`) e lojas de extensões nunca são abertas: `navigate` responde com erro e a aba não muda.

## Qualidade

## Fora de escopo
- Downloads de arquivos.
- Autenticação HTTP básica.

## Implementação
- src/extension/ferramentas.ts (navigate, wait_for)
- src/extension/util.ts (verificarUrl)

## Interface pública
- `navigate { url?: string, acao?: "voltar" | "avancar" | "recarregar", aba?: number }` → `{ url, titulo }`
- `wait_for { texto?: string, textoSumir?: string, elemento?: string, elementoSumir?: string, segundos?: number, timeoutMs?: number, aba?: number }` → `{ esperouMs: number, ref?: string }` (`ref` quando `elemento` foi usado)

## Removidos

## Referências
- Decisões: [[0002]]
- Evals: evals/navegacao/
