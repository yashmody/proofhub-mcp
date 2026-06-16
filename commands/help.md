---
description: ProofHub plugin — tools, context workflow, and setup help
---

Help the user use the **ProofHub** plugin. If they asked a specific ProofHub question, act on
it with the tools below rather than only printing this overview.

**Not working / first run?** → `/proofhub:setup` (guided config + verify). The usual culprit
is credentials in `~/.zshrc` that Claude Code can't see when launched from the Dock — set them
in `.claude/settings.local.json` `env` instead. CLI diagnostic: `proofhub doctor`.

**Work by context (skip repeating IDs):**
- `proofhub_set_context` — save a `project` (and `todolist`, optional `stageOrder`).
- `proofhub_get_context` — show what's saved. Every task tool then defaults to it.

**Tools (16):** `proofhub_list_projects`, `proofhub_list_todolists`, `proofhub_list_tasks`,
`proofhub_get_task`, `proofhub_create_task`, `proofhub_comment`, `proofhub_complete`,
`proofhub_reopen`, `proofhub_find_task`, `proofhub_list_stages`, `proofhub_set_stage`,
`proofhub_next_stage`, `proofhub_move_task`, `proofhub_shard_to_story` (BMAD ticket → story),
plus the two context tools above.

**Verify the connection:** `/mcp` lists the `proofhub` server; `proofhub_list_projects`
confirms auth.

**Same ops from a terminal:** the bundled `proofhub` CLI (`proofhub projects`, `proofhub add`,
`proofhub find`, `proofhub next`, `proofhub stage`, `proofhub move`, `proofhub done`, …).
