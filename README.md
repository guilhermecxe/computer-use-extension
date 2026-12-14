# computer-use-extension

Extensão do **Microsoft Edge** + servidor **MCP** local que deixa o Claude (Claude Code e Claude Desktop)
usar o navegador: abrir páginas, tirar screenshots, ler a página, clicar, digitar, preencher formulários
e inspecionar console e rede.

O Claude só mexe nas abas de um **grupo dedicado chamado "Claude"**; o resto do navegador fica de fora.

```
Claude (Code / Desktop) ──stdio── servidor MCP (Node) ──WebSocket 127.0.0.1:17321 + token── extensão Edge ──CDP── abas do grupo "Claude"
```

## Ferramentas

| Grupo | Tools |
|---|---|
| Abas | `tabs_list`, `tab_create`, `tab_select`, `tab_close` |
| Navegação | `navigate` (URL, voltar, avançar, recarregar), `wait_for` (texto, elemento por nome/papel, tempo) |
| Leitura | `screenshot`, `zoom`, `snapshot` (árvore de acessibilidade com refs), `find`, `get_text`, `get_html` |
| Ações | `click`, `hover`, `type`, `press_key`, `scroll`, `scroll_to`, `fill_form`, `drag` (por ref ou coordenada) |
| Diagnóstico | `console_messages`, `network_requests`, `evaluate_js` (desligável) |

Fluxo típico: `snapshot` ou `find` → pegar a `ref` → `click`/`type` pela ref → `wait_for` → `screenshot`.
As entradas de mouse e teclado chegam à página como entrada real do usuário (`isTrusted`).

## Instalação

Requisitos: Node 24+, Microsoft Edge.

```powershell
npm ci
npm run build
```

1. **Extensão:** em `edge://extensions`, ligue o *Modo de desenvolvedor* → *Carregar sem compactação* →
   escolha `dist/extension`.
2. **Token:** invente um token longo (ex.: `node -e "console.log(crypto.randomUUID())"`). Clique no ícone
   da extensão e preencha **porta** (padrão `17321`) e **token**. A tela mostra o estado da conexão.
3. **Cliente MCP:** registre o servidor com o mesmo token.

   Claude Code (`.mcp.json` na raiz do projeto em que for usar — não versione, contém o token):

   ```json
   {
     "mcpServers": {
       "edge": {
         "command": "node",
         "args": ["C:/Projetos/computer-use-extension/dist/server/main.js"],
         "env": { "CUE_TOKEN": "<seu token>" }
       }
     }
   }
   ```

   Claude Desktop: o mesmo bloco dentro de `mcpServers` no `claude_desktop_config.json`
   (*Configurações → Desenvolvedor → Editar configuração*). Use barras `/` nos caminhos e reinicie o app.
   Na versão da Microsoft Store o arquivo real fica em
   `%LOCALAPPDATA%\Claude-Data\claude_<id>\claude_desktop_config.json`.

Depois de atualizar o código, rode `npm run build`, recarregue a extensão em `edge://extensions` e
reinicie o cliente MCP.

### Variáveis do servidor

| Variável | Padrão | Uso |
|---|---|---|
| `CUE_TOKEN` | — (obrigatória) | Token que a extensão precisa apresentar |
| `CUE_PORTA` | `17321` | Porta da ponte WebSocket (só em `127.0.0.1`) |
| `CUE_TIMEOUT_MS` | `30000` | Tempo máximo de resposta da extensão por tool |
| `CUE_SEM_JS` | — | `1` remove a tool `evaluate_js` |

Vários clientes ao mesmo tempo (ex.: Claude Desktop abre duas instâncias) compartilham a extensão:
a primeira instância vira a central e as outras repassam por ela ([ADR 0004](decisions/0004-varias-instancias-com-central.md)).

## Segurança

- A ponte escuta só em `127.0.0.1`; conexões sem o token certo são recusadas.
- Páginas internas (`edge://`, `chrome://`, `about:` exceto `about:blank`) e lojas de extensões nunca são abertas.
- O Claude só enxerga e controla as abas do grupo "Claude".
- Trate o token como senha; se vazar, troque nos dois lados (extensão e cliente MCP).

## Desenvolvimento

Este projeto segue o processo **Phoenix** (software regenerável): `spec/` diz o que o sistema promete,
`evals/` prova, `decisions/` registra o porquê; o código em `src/` é descartável. Regras em [CLAUDE.md](CLAUDE.md).

```
spec/        abas, navegacao, leitura, acoes, diagnostico, conexao (itens B/I/Q com IDs)
evals/       provas executáveis por módulo (Vitest + Playwright no Edge instalado)
decisions/   ADRs: stack, ponte WebSocket + CDP, evals no Edge, várias instâncias
src/server/  servidor MCP (stdio) e ponte WebSocket
src/extension/  service worker MV3, CDP, tela de opções
```

```powershell
bash scripts/gates.sh                   # todos os gates (typecheck, unit, evals)
$env:PHOENIX_FAST=1; bash scripts/gates.sh   # pula os evals que abrem o navegador
```

Os evals usam o **Edge já instalado** (sem baixar navegador) e carregam a extensão via CDP
([ADR 0003](decisions/0003-evals-no-edge-instalado.md)). Qualquer alteração passa por `/mudanca`
no Claude Code: spec + evals primeiro, revisão, depois implementação.
