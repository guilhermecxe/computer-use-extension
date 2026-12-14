# computer-use-extension

A **Microsoft Edge** extension plus a local **MCP** server that lets Claude (Claude Code and Claude Desktop)
drive the browser: open pages, take screenshots, read the page, click, type, fill forms and inspect the
console and network.

## Why

Claude's built-in computer-use feature recently started blocking access to amazon.com
([anthropics/claude-code#114233](https://github.com/anthropics/claude-code/issues/114233)). Instead of waiting,
I built my own: a browser toolkit that runs entirely on my machine, inside my own browser profile, and that
I fully control.

## How it was built: Phoenix (regenerable software)

This project is also an experiment in **building fast, the modern way**. Code is now cheap to write with
an AI pair, so the code is treated as disposable. What has to survive is *what* the system promises,
*proof* that it keeps those promises, and *why* each choice was made. The approach is inspired by
[The Phoenix Architecture](https://chadfowler.com/regenerative-software/) (Chad Fowler).

| Durable (source of truth) | Disposable (regenerable) |
|---|---|
| [`spec/`](spec): what each module promises, as numbered items (`B1` behavior, `I1` invariant, `Q1` quality) | the implementation in [`src/`](src) |
| [`evals/`](evals): executable proofs; each declares the items it covers (`covers("B12")`) | unit tests of the implementation |
| [`decisions/`](decisions): ADRs explaining every non-obvious choice | |

What that buys:

- **Requirement verification.** A gate fails if any spec item has no eval covering it. The evals run
  against the real installed Edge with the real extension loaded, so they check observable behavior,
  not internals.
- **Decision traceability.** Every change goes spec → evals (red) → human review → implementation (green).
  It lands as two commits, `spec(...)` and `impl(...)`, whose messages list the affected IDs, the ADR and
  a summary of the conversation that led to the change.
- **Speed without drift.** The AI writes most of the code. Hooks stop it from editing `spec/`, `evals/` or
  `decisions/` without approval, and from finishing a task with red gates. Pre-commit and CI run the same
  gates.
- **Regenerability.** Any module can be deleted and rewritten from its spec and evals alone.

Example: the click-by-ref bug that closed dropdown menus became spec item
[`acoes:B12`](spec/acoes.md), then a failing eval, then the fix. See the commit history.

> Specs, evals, ADRs and code comments are written in Portuguese, my native language.

## Architecture

```
Claude (Code / Desktop) ──stdio── MCP server (Node) ──WebSocket 127.0.0.1:17321 + token── Edge extension ──CDP── tabs in the "Claude" group
```

- Claude only sees and controls tabs in a dedicated **tab group named "Claude"**. The rest of the browser
  is off-limits.
- The extension (Manifest V3) uses `chrome.debugger` (Chrome DevTools Protocol), so mouse and keyboard
  input reaches the page as trusted user input (`isTrusted`).
- Several MCP clients at once share one extension: the first server instance becomes the hub and the
  others relay through it ([ADR 0004](decisions/0004-varias-instancias-com-central.md)).

## Tools

| Group | Tools |
|---|---|
| Tabs | `tabs_list`, `tab_create`, `tab_select`, `tab_close` |
| Navigation | `navigate` (URL, back, forward, reload), `wait_for` (text, element by accessible name/role, time) |
| Reading | `screenshot`, `zoom`, `snapshot` (accessibility tree with refs), `find`, `get_text`, `get_html` |
| Actions | `click`, `hover`, `type`, `press_key`, `scroll`, `scroll_to`, `fill_form`, `drag` (by ref or coordinates) |
| Diagnostics | `console_messages`, `network_requests`, `evaluate_js` (can be disabled) |

Typical flow: `snapshot` or `find` → take a `ref` → `click`/`type` by ref → `wait_for` → `screenshot`.

## Setup

Requirements: Node 24+ and Microsoft Edge.

```powershell
npm ci
npm run build
```

1. **Extension:** open `edge://extensions`, turn on *Developer mode*, click *Load unpacked* and pick
   `dist/extension`.
2. **Token:** generate a long random token, for example `node -e "console.log(crypto.randomUUID())"`.
   Click the extension icon and enter the **port** (default `17321`) and the **token**. The popup shows the
   connection state.
3. **MCP client:** register the server with the same token.

   Claude Code: add a `.mcp.json` file to the project where you'll use it. Don't commit it, because it
   holds the token.

   ```json
   {
     "mcpServers": {
       "edge": {
         "command": "node",
         "args": ["<path-to-repo>/dist/server/main.js"],
         "env": { "CUE_TOKEN": "<your token>" }
       }
     }
   }
   ```

   Claude Desktop: add the same block under `mcpServers` in `claude_desktop_config.json`
   (*Settings → Developer → Edit config*). Use forward slashes in paths and restart the app. In the
   Microsoft Store build, the file the app actually reads is
   `%LOCALAPPDATA%\Claude-Data\claude_<id>\claude_desktop_config.json`.

After changing the code: run `npm run build`, reload the extension in `edge://extensions`, then restart the
MCP client.

### Server environment variables

| Variable | Default | Purpose |
|---|---|---|
| `CUE_TOKEN` | none (required) | Token the extension must present |
| `CUE_PORTA` | `17321` | WebSocket bridge port (bound to `127.0.0.1` only) |
| `CUE_TIMEOUT_MS` | `30000` | Max time to wait for the extension per tool call |
| `CUE_SEM_JS` | unset | Set to `1` to remove the `evaluate_js` tool |

## Security

- The bridge listens on `127.0.0.1` only, and connections without the right token are rejected.
- Browser-internal pages (`edge://`, `chrome://`, and `about:` except `about:blank`) and extension stores
  are never opened.
- Claude only sees and controls tabs in the "Claude" group.
- Treat the token like a password. If it leaks, change it on both sides (extension and MCP client).

## Development

```
spec/           abas, navegacao, leitura, acoes, diagnostico, conexao
evals/          executable proofs per module (Vitest + Playwright on the installed Edge)
decisions/      ADRs: stack, WebSocket + CDP bridge, evals on installed Edge, multiple instances
src/server/     MCP server (stdio) and WebSocket bridge
src/extension/  MV3 service worker, CDP layer, options popup
```

```powershell
bash scripts/gates.sh                        # all gates: coverage, typecheck, unit, evals
$env:PHOENIX_FAST=1; bash scripts/gates.sh   # skip the evals that open the browser
```

The evals use the **Edge already installed** on the machine, with no browser download, and load the
extension through CDP ([ADR 0003](decisions/0003-evals-no-edge-instalado.md)). Changes go through the
`/mudanca` skill in Claude Code; the full rules are in [CLAUDE.md](CLAUDE.md).
