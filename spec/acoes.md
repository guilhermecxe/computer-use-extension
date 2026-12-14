# Ações na página

## Intenção
Deixar a IA interagir com a página como uma pessoa: clicar, passar o mouse, digitar, rolar, arrastar
e preencher formulários, apontando elementos por ref ou por coordenadas do screenshot.

## Comportamentos
- B1: `click` com `ref` clica no elemento.
- B2: `click` com `x`, `y` clica nesse ponto do screenshot.
- B3: `click` aceita botão direito e do meio, clique duplo e triplo e teclas modificadoras (ctrl, shift, alt, meta).
- B4: `hover` posiciona o mouse sobre o elemento ou ponto, e a página reage como a um mouse real.
- B5: `type` digita o texto no elemento indicado por `ref` ou, sem `ref`, no elemento com foco.
- B6: `press_key` envia teclas e combinações (ex.: ctrl+a, Enter), repetindo quando pedido.
- B7: `scroll` rola a página no ponto indicado, na direção e quantidade pedidas.
- B8: `scroll_to` rola até o elemento da `ref` ficar visível.
- B9: `fill_form` preenche vários campos de uma vez: texto, seleção (select) e caixa de marcação, e a página percebe as mudanças.
- B10: `drag` arrasta de um elemento ou ponto até outro, e a página reconhece o arraste.
- B11: Uma ref que não existe mais (a página navegou ou o elemento sumiu) gera erro pedindo um novo `snapshot`.
- B12: Ações por ref só rolam a página quando o elemento está fora da área visível; um elemento já visível (ex.: item de um menu suspenso aberto, que fecha ao rolar) recebe a ação sem que a página role.
- B13: `scroll` também funciona quando a aba alvo não está visível (em segundo plano, ou com a janela do navegador minimizada ou encoberta): a página rola e a tool responde sem esperar o tempo limite.

## Invariantes (nunca podem quebrar)
- I1: Toda entrada de mouse e teclado gerada pelas ações chega à página como entrada confiável do usuário (`isTrusted`).

## Qualidade

## Fora de escopo
- Upload de arquivos e diálogos (alert/confirm/prompt): v2.
- Gestos de toque.

## Implementação
- src/extension/ferramentas.ts (click, hover, type, press_key, scroll, scroll_to, fill_form, drag)
- src/extension/util.ts (interpretarTeclas)

## Interface pública
Alvo de uma ação: `{ ref: string }` ou `{ x: number, y: number }` (coordenadas do screenshot).
- `click { ...alvo, botao?: "esquerdo" | "direito" | "meio", cliques?: 1 | 2 | 3, modificadores?: ("ctrl" | "shift" | "alt" | "meta")[], aba? }`
- `hover { ...alvo, aba? }`
- `type { texto: string, ref?: string, aba? }`
- `press_key { teclas: string, repetir?: number, aba? }` (combinações com `+`, ex.: `ctrl+a`)
- `scroll { x, y, direcao: "cima" | "baixo" | "esquerda" | "direita", quantidade?: number, aba? }`
- `scroll_to { ref: string, aba? }`
- `fill_form { campos: [{ ref: string, valor: string | boolean }], aba? }`
- `drag { de: alvo, para: alvo, aba? }`

Todas devolvem `{ ok: true }` em caso de sucesso.

## Removidos

## Referências
- Decisões: [[0002]]
- Evals: evals/acoes/
