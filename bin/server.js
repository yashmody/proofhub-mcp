#!/usr/bin/env node
// proofhub-mcp — MCP server entry. Launched by Claude Code from the plugin's .mcp.json as
//   node ${CLAUDE_PLUGIN_ROOT}/bin/server.js
// Credentials come from the environment (PROOFHUB_ACCOUNT / PROOFHUB_API_KEY), wired through
// the plugin's mcpServers.env — never committed.
import { ProofHubClient } from '../src/client.js';
import { loadConfig, NOT_CONFIGURED_HELP } from '../src/config.js';
import { buildTools } from '../src/tools.js';
import { runMcpServer } from '../src/mcp.js';

let cached;
function getClient() {
  if (cached) return cached;
  const cfg = loadConfig();
  if (!cfg.account || !cfg.apiKey) {
    // getClient() is lazy (see tools.js): tools/list still works, and a tools/call with no
    // credentials returns this guidance as the tool error instead of a cryptic failure.
    throw new Error(NOT_CONFIGURED_HELP);
  }
  cached = new ProofHubClient(cfg);
  return cached;
}

runMcpServer({ name: 'proofhub', version: '0.4.1', tools: buildTools(getClient) });
