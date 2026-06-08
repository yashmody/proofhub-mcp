#!/usr/bin/env node
// proofhub-mcp — MCP server entry. Launched by Claude Code from the plugin's .mcp.json as
//   node ${CLAUDE_PLUGIN_ROOT}/bin/server.js
// Credentials come from the environment (PROOFHUB_ACCOUNT / PROOFHUB_API_KEY), wired through
// the plugin's mcpServers.env — never committed.
import { ProofHubClient } from '../src/client.js';
import { loadConfig } from '../src/config.js';
import { buildTools } from '../src/tools.js';
import { runMcpServer } from '../src/mcp.js';

let cached;
function getClient() {
  if (cached) return cached;
  const cfg = loadConfig();
  if (!cfg.account || !cfg.apiKey) {
    throw new Error('ProofHub not configured: set PROOFHUB_ACCOUNT and PROOFHUB_API_KEY.');
  }
  cached = new ProofHubClient(cfg);
  return cached;
}

runMcpServer({ name: 'proofhub', version: '0.2.0', tools: buildTools(getClient) });
