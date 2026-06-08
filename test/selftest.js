// No-network self-test: client URL/normalisation, the MCP tool wiring, and the BMAD sharder.
import assert from 'node:assert';
import { ProofHubClient, asList } from '../src/client.js';
import { buildTools } from '../src/tools.js';
import { shardToStory } from '../src/bmad.js';

// ── client ───────────────────────────────────────────────────────────────────
assert.equal(
  new ProofHubClient({ account: 'acme', apiKey: 'k' }).baseUrl,
  'https://acme.proofhub.com/api/v3'
);
assert.equal(
  new ProofHubClient({ account: 'acme.proofhub.com', apiKey: 'k' }).baseUrl,
  'https://acme.proofhub.com/api/v3'
);
assert.deepEqual(asList([1, 2], 'x'), [1, 2]);
assert.deepEqual(asList({ projects: [1] }, 'projects'), [1]);
assert.deepEqual(asList({ data: [9] }, 'projects'), [9]);
assert.deepEqual(asList(null, 'x'), []);
assert.throws(() => new ProofHubClient({ account: 'a' }));

// ── MCP tools ─────────────────────────────────────────────────────────────────
const tools = buildTools(() => {
  throw new Error('should not call the client for list/schema checks');
});
const names = tools.map((t) => t.name);
for (const expected of [
  'proofhub_list_projects',
  'proofhub_list_tasks',
  'proofhub_create_task',
  'proofhub_comment',
  'proofhub_complete',
  'proofhub_shard_to_story',
]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}
// Every tool has a name, description, and an object inputSchema.
for (const t of tools) {
  assert.ok(t.name && t.description, `tool ${t.name} missing metadata`);
  assert.equal(t.inputSchema.type, 'object');
  assert.equal(typeof t.handler, 'function');
}

// ── BMAD sharder ──────────────────────────────────────────────────────────────
const story = shardToStory(
  {
    ticket: '293931',
    id: 534467726500,
    title: 'Integrate DEPT SSO',
    description: '<div>Wire Google SSO into the login flow.<br/>Must support TOTP.</div>',
  },
  { project: '9654620832', todolist: '271191425865' }
);
assert.ok(story.includes('# Integrate DEPT SSO'));
assert.ok(story.includes('## Acceptance Criteria'));
assert.ok(story.includes('## Dev Notes'));
assert.ok(story.includes('Wire Google SSO')); // HTML stripped, context embedded
assert.ok(!story.includes('<div>')); // no raw HTML
assert.ok(/role: swe/.test(story), 'SSO/TOTP should suggest swe'); // role heuristic

console.log('proofhub-mcp selftest: OK');
