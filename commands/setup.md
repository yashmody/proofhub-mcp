---
description: Configure ProofHub credentials and verify the MCP server is connected
argument-hint: "[account subdomain] [api key]"
---

You are helping the user get the **ProofHub MCP server** working end-to-end. Be concise and
do the work for them — don't just print instructions. Never echo the API key back in chat or
write it into any git-tracked file.

## 1. Diagnose what's already there

- Run the bundled diagnostic:
  `node "${CLAUDE_PLUGIN_ROOT}/bin/proofhub.js" doctor`
  (If `${CLAUDE_PLUGIN_ROOT}` isn't set, find it: the file lives under
  `~/.claude/plugins/cache/proofhub-mcp/proofhub/*/bin/proofhub.js`.)
- If it prints **"OK — authenticated"**, ProofHub is already configured. Confirm the tools work
  by calling `proofhub_list_projects`, tell the user it's working, and stop here.
- If `PROOFHUB_ACCOUNT` / `PROOFHUB_API_KEY` show **MISSING**, continue.

## 2. Collect credentials

If `$1` / `$2` were passed, use them as the account subdomain and API key. Otherwise ask the
user for:
- **Account subdomain** — the `xxx` in `xxx.proofhub.com`.
- **API key** — ProofHub → avatar → **Settings → API**.

## 3. Write the credentials (recommended: settings.local.json)

This is the **launch-independent** path — it works whether Claude Code is started from a
terminal or the macOS Dock/Finder (the Dock does NOT source `~/.zshrc`, which is the usual
reason `${PROOFHUB_API_KEY}` resolves empty and ProofHub returns *WRONG ACCESS TOKEN, code 1001*).

Read the project's `.claude/settings.local.json` (create `{}` if missing) and **merge** an
`env` block — do not clobber existing keys:

```json
{
  "env": {
    "PROOFHUB_ACCOUNT": "<subdomain>",
    "PROOFHUB_API_KEY": "<key>"
  }
}
```

First verify `.claude/settings.local.json` is gitignored (`git check-ignore .claude/settings.local.json`).
It normally is. **Never** put the key in `.claude/settings.json` — that file is committed.

(Alternative, any terminal, no restart needed for the CLI:
`node "${CLAUDE_PLUGIN_ROOT}/bin/proofhub.js" login --account <subdomain> --key <key>`
writes `~/.config/proofhub/config.json` at chmod 600.)

## 4. Restart and verify

- Tell the user to **fully quit and reopen Claude Code** (Cmd/Ctrl-Q) so the MCP server picks
  up the new environment — a reload is not enough.
- After restart: run `/mcp` to confirm the `proofhub` server is **connected**, then call
  `proofhub_list_projects` to confirm auth. `proofhub doctor` also re-checks from the CLI.
