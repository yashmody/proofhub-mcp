# ProofHub MCP — Team Test Plan

Validates the three faces of `proofhub-mcp` against a **real ProofHub account**: the **CLI**, the
**MCP server** (in Claude Code), and the **BMAD sharder**. Run this from a clone **before** the npm
release; a short post-publish smoke test is at the end.

## Prerequisites

- **Node ≥ 18** (`node -v`).
- A **ProofHub account** on a plan with **API access**, and an **API key**
  (ProofHub → *My Profile → API access*).
- A **throwaway TEST project** with at least one **todolist** and a couple of **tasks** — so the
  write tests (create / comment / complete) don't touch real work.
- For the MCP part: **Claude Code** installed.
- A clone of the repo; run CLI commands from its root as `node bin/proofhub.js <cmd>`.

## ⚠️ Safety rules for testers

1. **Never commit or paste your API key.** Use the environment or `proofhub login` (the file is
   written `chmod 600`). The key is yours; the package ships nothing.
2. **Use the TEST project** for create / comment / complete. Don't mutate production tasks.
3. The client self-throttles (~25 req/10 s) — if you script loops, that's expected, not a hang.

## Setup A — CLI

```sh
export PROOFHUB_ACCOUNT="yourteam"        # "yourteam" or "yourteam.proofhub.com"
export PROOFHUB_API_KEY="<your-key>"
# (alternative: `node bin/proofhub.js login --account yourteam --key <key>`)
node bin/proofhub.js ping
```

## Setup B — MCP server in Claude Code

```sh
/plugin marketplace add yashmody/proofhub-mcp
/plugin install proofhub@proofhub-mcp
```
Export `PROOFHUB_ACCOUNT` / `PROOFHUB_API_KEY` **before launching Claude Code**, then run `/mcp`
and confirm the **`proofhub`** server shows **connected** with 8 tools.

---

## Part A — CLI functional tests

| ID | Run | Expected | ✅/❌ | Notes |
|----|-----|----------|------|-------|
| A1 | `ping` | `OK — authenticated to <acct>. N project(s) visible.` | | auth works |
| A2 | `projects` | list of `id  title` | | |
| A3 | `todolists <projectId>` | list of todolists | | |
| A4 | `tasks <projectId> <todolistId>` | `[ ] <ticket>  <title>` rows; ticket number shown (not internal id) | | fix #4 |
| A5 | `get <projectId> <todolistId> <ticket>` | full task JSON | | accepts ticket number |
| A6 | `create <projectId> <todolistId> --title "QA test"` | `Created task <id>: QA test` (appears in ProofHub) | | TEST project only |
| A7 | `comment <projectId> <todolistId> <ticket> --body "QA note"` | `Commented on task <ticket>.` (visible in ProofHub) | | resolves ticket→id |
| A8 | `complete <projectId> <todolistId> <ticket>` | `Marked task <ticket> complete.` | | resolves ticket→id |
| A9 | `sync --project <projectId> --out backlog` | `sync: N story file(s) written to backlog/` | | see Part C |
| A10 | `push --project <id> --todolist <id> --task <ticket> --comment "x" --complete` | one-shot comment + complete | | |

## Part B — MCP tools (in Claude Code)

Ask Claude to use each tool, or verify via `/mcp`. Tools appear as `mcp__proofhub__*`.

| ID | Tool / ask | Expected | ✅/❌ | Notes |
|----|-----------|----------|------|-------|
| B1 | `/mcp` | `proofhub` connected, 8 tools listed | | |
| B2 | "list my ProofHub projects" → `list_projects` | project list | | |
| B3 | `list_todolists` / `list_tasks` | lists; tasks show ticket numbers | | |
| B4 | `get_task` (by ticket) | full JSON | | |
| B5 | `create_task` (TEST project) | task created | | |
| B6 | `comment` / `complete` (by ticket) | success strings; reflected in ProofHub | | |
| B7 | tools/list before creds set | lists schemas **without** calling the API | | lazy client |
| B8 | a tools/call with **no** creds | clear "ProofHub not configured" error, server stays up | | |

## Part C — BMAD sharding

| ID | Run | Expected | ✅/❌ | Notes |
|----|-----|----------|------|-------|
| C1 | `shard_to_story` (MCP) or `sync` (CLI) on a ticket with an **HTML** description | story has `## Story / Context / Acceptance Criteria / Dev Notes / Tasks`; **HTML stripped** (no `<div>`/`<br>`) | | |
| C2 | check frontmatter | `id` (ticket), `proofhub_internal_id`, `project`, `todolist`, `role`, `tier`, `branch`, `status: todo` | | |
| C3 | shard an **auth/SSO/security** ticket | suggests `role: swe`, higher tier | | heuristic |
| C4 | shard a **deploy/migration/CI** ticket | suggests `role: devops` | | heuristic |
| C5 | "act on the story without re-opening the ticket" check | a dev could start from the story alone (context embedded) | | the BMAD goal |
| C6 | re-run `sync` | existing files **preserved** (no overwrite) unless `--force` | | idempotent |

## Part D — Errors, edges, non-functional

| ID | Run | Expected | ✅/❌ | Notes |
|----|-----|----------|------|-------|
| D1 | any command with **no** creds | clear "ProofHub is not configured…" message, exit 1 | | |
| D2 | bad `--key` | a `ProofHub … -> <message>` error, not a stack trace | | |
| D3 | nonexistent project/todolist id | clean API error surfaced | | |
| D4 | a write that ProofHub rejects via HTTP-200 `{code,message}` | surfaced as an **error**, not false "success" | | client guard |
| D5 | `node test/selftest.js` | `proofhub-mcp selftest: OK` | | no network |
| D6 | library use: `node -e "import('proofhub-mcp').then(m=>console.log(Object.keys(m)))"` (after `npm link`) | exports incl. `ProofHubClient`, `shardToStory` | | standalone/no-LLM |
| D7 | confirm `git grep` finds **no API key** anywhere in the repo | nothing | | BYOK hygiene |

## Post-publish smoke test (after npm release)

```sh
npm view proofhub-mcp version            # → the released version
export PROOFHUB_ACCOUNT=... PROOFHUB_API_KEY=...
npx -p proofhub-mcp proofhub ping        # runs the published CLI bin
```

## Sign-off

| Area | Owner | Result | Date |
|------|-------|--------|------|
| CLI (Part A) | | | |
| MCP (Part B) | | | |
| BMAD (Part C) | | | |
| Errors/edges (Part D) | | | |

**Ship decision:** ⬜ Go ⬜ No-go — _____________________
