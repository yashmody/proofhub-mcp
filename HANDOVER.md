# Handover — proofhub-mcp → Skip

**You (Skip) now own this repo**, alongside `claude-code-todo`. They are independent
open-source Claude Code plugins. The DEPT "Anatomy of Code" repo consumes this one via a pinned
dev-dependency (`github:yashmody/proofhub-mcp#v0.1.0`) and does **not** contain its source —
so this repo is the single source of truth.

## State at handover

- Public: <https://github.com/yashmody/proofhub-mcp> · **v0.3.0** in progress (not yet tagged).
- **16 MCP tools** (was 8): original 8 plus `set_context`, `get_context`, `find_task`, `reopen`, `list_stages`, `set_stage`, `next_stage`, `move_task`.
- Context + stage moves landed; `/proofhub` global slash command created.
- Install: `/plugin marketplace add yashmody/proofhub-mcp` → `/plugin install proofhub@proofhub-mcp`.

## What it does

- **MCP server (primary):** 16 `mcp__proofhub__*` tools — list / get / create / comment / complete tasks, plus context management, cross-project find, stage moves, and board advancement.
- **Context:** `set_context` / `get_context` save project + todolist + optional stageOrder; all task-scoped tools default to context so IDs don't need repeating.
- **Stage moves:** `next_stage` auto-advances one column; `set_stage` targets a specific stage by name or id; stages are discovered by scanning tasks (no dedicated API endpoint).
- **BMAD:** `proofhub_shard_to_story` turns a ticket into a self-contained story (Context / Acceptance Criteria / Dev Notes / Tasks) with a suggested role + model tier.
- **CLI (bundled):** matching context-aware verbs (`use`, `use-list`, `status`, `stages`, `next`, `stage`, `move`, `find`, `done`, `reopen`, `note`, `unset`) plus all original explicit-ID commands.

## Conventions, release flow, gotchas

See `CLAUDE.md`.

## Suggested next

- `npm publish` to claim the `proofhub-mcp` name (needs `npm login`).
- CLI/MCP parity: add a `shard` subcommand to the CLI to match the MCP tool.
- More tools: assignees, labels, time entries; pagination for large boards.

Handed off from the DEPT Anatomy-of-Code operating model (built by *pb*, dogfooded via the TENET
board) — 2026-06.
