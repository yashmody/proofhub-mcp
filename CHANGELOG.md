# Changelog

## 0.4.1

- Maintenance release — version bump only; no functional changes since 0.4.0.

## 0.4.0

- **Fix — stage/board tools were broken at the MCP layer** (two stacked bugs, both verified against a live board):
  - **Ticket→internal-id resolution** trusted the single-task `GET …/tasks/{ticket}`, but ProofHub ignores the ticket on that endpoint and returns the **whole list** — so `get_task` / `set_stage` / `next_stage` (and latently `comment` / `complete` / `reopen`) resolved every ticket to the **first task in the list**. Now resolved via the list endpoint (`findTaskByRef` in `client.js`); applied to the MCP tools and the CLI for parity.
  - **`setStage` body** sent `move_task:true` **without `project`**, which ProofHub rejects with HTTP-200 `{code:1301}` "Invalid request". In-list stage changes now use a plain `{ stage }` PUT. `moveTask` now always includes `project` (defaults to the source project) for the same reason.
- **Breaking — MCP tool names dropped the redundant `proofhub_` prefix** (`proofhub_set_stage` → `set_stage`, etc.), so they surface to Claude as `mcp__proofhub__set_stage` instead of `mcp__proofhub__proofhub_set_stage`. The marketplace name, plugin name, MCP server key, and install command are unchanged. Update any scripts that referenced the old tool names.
- **`/proofhub` slash command is now bundled in the plugin** at `commands/proofhub.md` (v0.3.0 only created it as a global `~/.claude/commands/` file, so it never shipped on install). Joins the `/proofhub:setup` and `/proofhub:help` commands from 0.3.1; routes every subcommand to the `mcp__proofhub__*` tools, falling back to the bundled CLI for `login`/`ping`/`sync`/`push`/`unset`.
- New offline regression tests for `findTaskByRef`, `setStage`, and `moveTask` body shapes.

## 0.3.1

- **Config resolution ignores blank / unexpanded `${VAR}` env values** (`src/config.js`): when
  `PROOFHUB_ACCOUNT` / `PROOFHUB_API_KEY` are absent from Claude Code's process environment, the
  `.mcp.json` placeholder could arrive empty or as the literal `"${PROOFHUB_API_KEY}"` and get
  sent as the key → ProofHub *WRONG ACCESS TOKEN (code 1001)*. Such values are now treated as
  unset, so the `~/.config/proofhub/config.json` fallback (or a clear not-configured error)
  takes over.
- **Actionable not-configured message** (`NOT_CONFIGURED_HELP`, shared by the MCP server, the
  CLI, and `doctor`): names the `.claude/settings.local.json` `env` block as the
  launch-independent fix and warns that a `~/.zshrc` export isn't seen when Claude Code is
  launched from the macOS Dock/Finder.
- **Bundled slash commands** (`commands/`): `/proofhub:setup` (guided configure + verify) and
  `/proofhub:help` (tools + context workflow) — now actually ship with the plugin (the prior
  `/proofhub` command referenced in 0.3.0 notes was never bundled).
- **New CLI verb `proofhub doctor`**: reports where each credential resolved from and makes a
  live auth call, so a missing vs. present-but-rejected key is obvious. Added to `proofhub help`.
- **`commands/` added to package `files`** so an npm publish includes the slash commands.

## 0.3.0

- **Context store** (`src/state.js`): `loadState / saveState / clearState` persist the current project + todolist + optional stageOrder at `~/.config/proofhub/state.json` (overridable via `PROOFHUB_STATE_PATH`). Env vars `PROOFHUB_PROJECT` / `PROOFHUB_TODOLIST` win over file. Atomic write (tmp + rename), mode 0600.
- **8 new MCP tools** (→ 16 total): `proofhub_set_context`, `proofhub_get_context`, `proofhub_find_task`, `proofhub_reopen`, `proofhub_list_stages`, `proofhub_set_stage`, `proofhub_next_stage`, `proofhub_move_task`.
- **Context fallback** on all 7 task-scoped existing tools: `project` / `todolist` default to saved context; `required` is `[]` on those tools.
- **New CLI verbs** (additive, all existing commands unchanged): `use`, `use-list`, `status`, `unset`, `lists`, `stages`, `add`, `find`, `done`, `reopen`, `note`, `stage`, `next`, `move`.
- **`proofhub_next_stage`**: automatically advances a task one stage forward by scanning the board's stages (ordered by id ascending as best-effort board order); `stageOrder` context overrides the inferred order for custom boards.
- **`proofhub_set_stage` / CLI `stage`**: moves a task to a named or numeric stage; resolves name → id via `stagesInProject` (scans tasks).
- **`proofhub_move_task` / CLI `move`**: moves a task to another list/project (`move_task: true` body).
- **New client helpers**: `matchTasks`, `findTasksAcrossProject`, `stagesInProject`, `nextStage`, `moveTask`, `setStage` — all pure or throttle-safe sequential network calls.
- **Global `/proofhub` slash command** (`~/.claude/commands/proofhub.md`) routes subcommands to MCP tools (preferred) or CLI.
- **`src/index.js`** exports all new state + client helpers.
- **`cli.js`** exports `parse` and `commands` for testability (no behavior change).
- Stage-only moves use `move_task: true` with the same list — safe choice per ProofHub PUT semantics.

## 0.2.0

- **CLI `sync` now emits the same canonical story as the MCP `shard_to_story` tool** — it strips HTML and suggests a role/tier, instead of a second inline template that had drifted (and shipped raw HTML in the brief).
- **`shardToStory` is now exported** from the package entry (`index.js`), so the BMAD sharder is usable as a library / node plugin, not just over MCP.
- **CLI `tasks` shows the friendly ticket number** (consistent with the MCP `list_tasks` tool) instead of the internal id.
- **Docs:** corrected the README CLI example to `npx -p proofhub-mcp proofhub …` (the bare form ran the server bin).
- Added a `prepublishOnly: npm test` gate so a failing build can't be published.

## 0.1.0

- Initial release: zero-dependency ProofHub v3 client, CLI (`proofhub`), MCP server (`proofhub-mcp` — hand-rolled stdio JSON-RPC, no SDK), and the BMAD ticket-to-story sharder. Bring-your-own-key.
