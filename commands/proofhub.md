---
description: ProofHub from Claude Code — set context, list/find/create tasks, advance board stages, and shard tickets into BMAD stories. Routes subcommands to the proofhub MCP tools (falls back to the bundled CLI).
argument-hint: <subcommand> [args]   e.g. use 9654620832 | status | add "QA smoke" | find QA | next 293931 | stage 293931 Review | shard 293931
disable-model-invocation: true
allowed-tools: mcp__proofhub__set_context, mcp__proofhub__get_context, mcp__proofhub__list_projects, mcp__proofhub__list_todolists, mcp__proofhub__list_tasks, mcp__proofhub__get_task, mcp__proofhub__create_task, mcp__proofhub__comment, mcp__proofhub__complete, mcp__proofhub__reopen, mcp__proofhub__find_task, mcp__proofhub__list_stages, mcp__proofhub__set_stage, mcp__proofhub__next_stage, mcp__proofhub__move_task, mcp__proofhub__shard_to_story, Bash(node ${CLAUDE_PLUGIN_ROOT}/bin/proofhub.js *)
---

# /proofhub — route a subcommand to ProofHub

You are dispatching a ProofHub action. The full invocation is:

```
proofhub $ARGUMENTS
```

- First token = **subcommand**: `$0`
- Remaining tokens = its arguments: `$1`, `$2`, … (indexed args use shell-style quoting, so a quoted multi-word value like `"QA smoke"` is a single argument).

If `$ARGUMENTS` is empty, do not guess — print the subcommand list at the bottom of this file and stop.

## How to dispatch

Prefer the native MCP tool (`mcp__proofhub__*`) for every subcommand below. The server reads
`PROOFHUB_ACCOUNT` / `PROOFHUB_API_KEY` from the environment and keeps project/todolist/stageOrder
**context** server-side, so once the user runs `use` / `use-list`, later subcommands need no IDs.
Only fall back to the bundled CLI for subcommands that have **no** MCP tool (see the CLI-only table).

Map `$0` to exactly one action. Pass the user's positional args through to the tool's named
parameters as shown. Do not invent arguments the user didn't supply (e.g. never fabricate a
`project`/`todolist` — the tool falls back to saved context, and will return a clear error if
context is missing). After the tool returns, report its result text plainly.

### Subcommand → MCP tool

| Subcommand (`$0`) | Args | MCP tool | Tool arguments |
|---|---|---|---|
| `use` | `<projectId>` | `mcp__proofhub__set_context` | `project: $1` |
| `use-list` | `<todolistId>` | `mcp__proofhub__set_context` | `todolist: $1` |
| `status` | — | `mcp__proofhub__get_context` | (none) |
| `projects` | — | `mcp__proofhub__list_projects` | (none) |
| `lists` | `[projectId]` | `mcp__proofhub__list_todolists` | `project: $1` (omit to use context) |
| `tasks` | `[projectId] [todolistId]` | `mcp__proofhub__list_tasks` | `project`/`todolist` only if the user gave them; else omit for context |
| `get` | `<ticket>` | `mcp__proofhub__get_task` | `task: $1` |
| `add` | `"<title>"` | `mcp__proofhub__create_task` | `title: $1` (pass `description`/`due` only if the user supplied them) |
| `find` | `"<text>"` | `mcp__proofhub__find_task` | `text: $1` |
| `note` | `<ticket> "<text>"` | `mcp__proofhub__comment` | `task: $1, body: $2` |
| `done` | `<ticket>` | `mcp__proofhub__complete` | `task: $1` |
| `reopen` | `<ticket>` | `mcp__proofhub__reopen` | `task: $1` |
| `stages` | — | `mcp__proofhub__list_stages` | (none) |
| `stages --set` | `"A,B,C"` | `mcp__proofhub__set_context` | `stageOrder: "<the comma list>"` |
| `stage` | `<ticket> <stageName\|id>` | `mcp__proofhub__set_stage` | `task: $1, stage: $2` |
| `next` | `<ticket>` | `mcp__proofhub__next_stage` | `task: $1` |
| `move` | `<ticket> --to-list <id> [--to-project <id>]` | `mcp__proofhub__move_task` | `task: <ticket>, to_list: <id>, to_project: <id if given>` |
| `shard` | `<ticket>` | `mcp__proofhub__shard_to_story` | `task: $1` |

Notes:
- `use` and `use-list` both call `set_context` with a single field — don't clear the other.
- For `stages --set "Backlog,In Progress,Review,Done"`, take the quoted comma-separated list and
  pass it verbatim as the `stageOrder` string to `set_context`.
- For `move`, parse the `--to-list` / `--to-project` flags from the args; the ticket is the first
  positional. `to_list` is required — if it's missing, ask the user for the target list id.
- Explicit-id forms still work: if the user passes `--project <id>` / `--todolist <id>` (or extra
  positionals on `tasks`/`get`), forward them as the tool's `project` / `todolist` params to
  override saved context for that one call.

### CLI-only fallback (no MCP tool exists)

For these, run the bundled CLI via Bash (it shares the same context file and key resolution):

| Subcommand | Command to run |
|---|---|
| `login` | `node ${CLAUDE_PLUGIN_ROOT}/bin/proofhub.js login --account <subdomain> --key <key>` |
| `ping` | `node ${CLAUDE_PLUGIN_ROOT}/bin/proofhub.js ping` |
| `unset` | `node ${CLAUDE_PLUGIN_ROOT}/bin/proofhub.js unset $1`  (`project` \| `list` \| `stages` \| `all`) |
| `sync` | `node ${CLAUDE_PLUGIN_ROOT}/bin/proofhub.js sync --project <id> [--out backlog]` |
| `push` | `node ${CLAUDE_PLUGIN_ROOT}/bin/proofhub.js push --project <id> --todolist <id> --task <id> [--complete] [--comment "..."]` |

(Any subcommand not listed anywhere: run `node ${CLAUDE_PLUGIN_ROOT}/bin/proofhub.js help` and show the user the usage.)

## Unknown / empty subcommand

If `$0` is empty or unrecognized, print this and stop:

```
/proofhub subcommands:
  Context : use <projectId> · use-list <todolistId> · status · unset [project|list|stages|all]
  Read    : projects · lists [projectId] · tasks · get <ticket> · find "<text>" · stages
  Write   : add "<title>" · note <ticket> "<text>" · done <ticket> · reopen <ticket>
  Board   : stage <ticket> <name|id> · next <ticket> · stages --set "A,B,C" · move <ticket> --to-list <id>
  BMAD    : shard <ticket>
  CLI-only: login · ping · sync --project <id> · push --project <id> --todolist <id> --task <id>
```
