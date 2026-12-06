# Leitura da página

## Intenção
Deixar a IA ver e entender a página: por imagem (screenshot) e por texto estruturado (árvore de
acessibilidade com refs, texto, HTML), sempre com tamanho controlado.

## Comportamentos
- B1: `screenshot` devolve uma imagem da área visível da aba e suas dimensões; coordenadas nessa imagem são as mesmas aceitas pelas ações (spec/acoes.md).
- B2: `screenshot` com `paginaInteira` devolve a página inteira, mais alta que a área visível quando a página rola.
- B3: `zoom` devolve uma imagem só da região pedida, com a proporção da região e sem reduzir a resolução (pelo menos um pixel de imagem por pixel da região).
- B4: `snapshot` devolve a árvore de acessibilidade em texto, com papel e nome de cada elemento e uma ref (`[ref=...]`) para cada elemento interativo.
- B5: `snapshot` com `somenteInterativos` devolve só os elementos interativos.
- B6: `find` procura elementos por texto ou papel e devolve refs, papel e nome dos que combinam.
- B7: `get_text` devolve o texto visível da página, sem marcação.
- B8: `get_html` devolve o HTML da página ou, com `ref`, só do elemento.
- B9: Saídas de texto maiores que `maxCaracteres` são cortadas, e o resultado avisa que houve corte.

## Invariantes (nunca podem quebrar)
- I1: Uma ref obtida em `snapshot` ou `find` aponta para o mesmo elemento em qualquer tool até a página navegar.

## Qualidade

## Fora de escopo
- OCR de imagens e canvas.
- Leitura de iframes de outra origem.

## Implementação
- src/extension/ferramentas.ts (screenshot, zoom, snapshot, find, get_text, get_html)
- src/extension/util.ts (formatarArvore, procurar, truncar, dimensoesPng)

## Interface pública
- `screenshot { paginaInteira?: boolean, aba? }` → bloco de imagem + `{ largura, altura }`
- `zoom { regiao: [x0, y0, x1, y1], aba? }` → bloco de imagem + `{ largura, altura }`
- `snapshot { somenteInterativos?: boolean, maxCaracteres?: number, aba? }` → `{ arvore: string, truncado: boolean }`
- `find { consulta: string, aba? }` → `{ resultados: [{ ref, papel, nome }] }`
- `get_text { maxCaracteres?, aba? }` → `{ texto, truncado }`
- `get_html { ref?: string, maxCaracteres?, aba? }` → `{ html, truncado }`

## Removidos

## Referências
- Decisões: [[0002]]
- Evals: evals/leitura/
