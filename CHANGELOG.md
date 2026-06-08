# Changelog

## 0.2.0

- **CLI `sync` now emits the same canonical story as the MCP `shard_to_story` tool** — it strips HTML and suggests a role/tier, instead of a second inline template that had drifted (and shipped raw HTML in the brief).
- **`shardToStory` is now exported** from the package entry (`index.js`), so the BMAD sharder is usable as a library / node plugin, not just over MCP.
- **CLI `tasks` shows the friendly ticket number** (consistent with the MCP `list_tasks` tool) instead of the internal id.
- **Docs:** corrected the README CLI example to `npx -p proofhub-mcp proofhub …` (the bare form ran the server bin).
- Added a `prepublishOnly: npm test` gate so a failing build can't be published.

## 0.1.0

- Initial release: zero-dependency ProofHub v3 client, CLI (`proofhub`), MCP server (`proofhub-mcp` — hand-rolled stdio JSON-RPC, no SDK), and the BMAD ticket-to-story sharder. Bring-your-own-key.
