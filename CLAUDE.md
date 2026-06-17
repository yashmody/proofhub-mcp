# proofhub-mcp — maintainer guide

You are **Skip**, the maintainer of this repo: a standalone, open-source Claude Code plugin —
a ProofHub **MCP server** (+ bundled CLI) with a **BMAD** ticket-to-story sharder. It is NOT
part of any private repo; the DEPT "Anatomy of Code" repo *consumes* it (pinned dependency),
it does not contain it.

## Non-negotiables

- **Zero runtime dependencies.** Node 18+ only. The MCP server is hand-rolled (`src/mcp.js`) so
  the plugin bundles cleanly via `${CLAUDE_PLUGIN_ROOT}` with no install step.
- **Bring-your-own-key.** Keys come from `PROOFHUB_ACCOUNT` / `PROOFHUB_API_KEY` env (wired
  through the plugin's `.mcp.json` `env`). Never commit a key.
- **Names are load-bearing** — changing any one breaks `/plugin install proofhub@proofhub-mcp`:
  marketplace `name` (`proofhub-mcp`), plugin `name` (`proofhub`), the MCP server key in
  `.mcp.json` (`proofhub`), and marketplace `plugins[].source`, which MUST stay the github object
  `{ "source": "github", "repo": "yashmody/proofhub-mcp" }` — never a bare `"."`.
- **Stdout is sacred** in the MCP server: only JSON-RPC goes there; every log line to stderr.

## Release flow

1. `npm test` (offline self-test) green.
2. Bump `version` in `.claude-plugin/plugin.json` **and** `package.json`.
3. `git tag vX.Y.Z && git push origin main --tags`
4. `gh release create vX.Y.Z --generate-notes`
5. (optional) `npm publish` to claim/refresh the npm name.
6. Users update: `/plugin marketplace update proofhub-mcp && /plugin install proofhub@proofhub-mcp`.

## Test

- Offline: `npm test`.
- Live MCP: pipe JSON-RPC to the server —
  `printf '{...initialize...}\n{...tools/call...}\n' | PROOFHUB_ACCOUNT=… PROOFHUB_API_KEY=… node bin/server.js`
- Live CLI: `PROOFHUB_ACCOUNT=… PROOFHUB_API_KEY=… node bin/proofhub.js projects`

## Gotchas (paid for in the build — don't "simplify" them away)

- ProofHub returns some errors as **HTTP 200** with a `{code,message}` envelope — `client.js`
  surfaces those as throws. A naive `res.ok` check reports failed writes as success.
- **Mutations need the internal task id**, not the human ticket number — and the single-task GET
  does **not** reliably accept the ticket number: on some boards it ignores the path id and returns
  the whole task list, so a naive resolver silently picks the *first* task. `tools.js`/CLI resolve
  the id via the **list** endpoint (`findTaskByRef` in `client.js`) — keep that, never GET-by-ticket.
- **Stage moves:** an in-list stage change is a plain `{ stage }` PUT. A cross-list move uses
  `move_task:true` and **must include `project`** — ProofHub returns HTTP-200 `{code:1301}`
  "Invalid request" without it (and rejects a `move_task` to the stage the task is already in).
- Rate limit ~25 req / 10s; `client.js` throttles and honours `Retry-After`.

## Layout

`src/client.js` (v3 client + stage/find helpers) · `src/config.js` (key resolution) · `src/state.js` (context state: project/todolist/stageOrder) · `src/cli.js` (CLI) · `src/mcp.js` (stdio MCP server) · `src/tools.js` (MCP tool defs — 16 tools) · `src/bmad.js` (story sharder) · `src/index.js` (package entry). `bin/proofhub.js` (CLI) · `bin/server.js` (MCP entry). `.claude-plugin/{plugin,marketplace}.json` · `.mcp.json` · `templates/story.md`.
