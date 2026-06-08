# Handover — proofhub-mcp → Skip

**You (Skip) now own this repo**, alongside `claude-code-todo`. They are independent
open-source Claude Code plugins. The DEPT "Anatomy of Code" repo consumes this one via a pinned
dev-dependency (`github:yashmody/proofhub-mcp#v0.1.0`) and does **not** contain its source —
so this repo is the single source of truth.

## State at handover

- Public: <https://github.com/yashmody/proofhub-mcp> · **v0.1.0** released.
- Verified live against a real ProofHub board: MCP `initialize` handshake, `tools/list`
  (8 tools), `tools/call` (`list_projects`, `shard_to_story`), and the bundled CLI.
- Install: `/plugin marketplace add yashmody/proofhub-mcp` → `/plugin install proofhub@proofhub-mcp`.

## What it does

- **MCP server (primary):** `mcp__proofhub__*` tools to list / get / create / comment / complete
  tasks.
- **BMAD:** `proofhub_shard_to_story` turns a ticket into a self-contained story (Context /
  Acceptance Criteria / Dev Notes / Tasks) with a suggested role + model tier.
- **CLI (bundled):** the same operations for terminal / CI / cron.

## Conventions, release flow, gotchas

See `CLAUDE.md`.

## Suggested next

- `npm publish` to claim the `proofhub-mcp` name (needs `npm login`).
- CLI/MCP parity: add a `shard` subcommand to the CLI to match the MCP tool.
- More tools: assignees, labels, time entries; pagination for large boards.

Handed off from the DEPT Anatomy-of-Code operating model (built by *pb*, dogfooded via the TENET
board) — 2026-06.
