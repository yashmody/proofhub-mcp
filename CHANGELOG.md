# Changelog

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
