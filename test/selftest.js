// No-network self-test: client URL/normalisation, state, the MCP tool wiring, and the BMAD sharder.
import assert from 'node:assert';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync, unlinkSync } from 'node:fs';
import { ProofHubClient, asList, matchTasks, nextStage, findTaskByRef, setStage, moveTask } from '../src/client.js';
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

// ── matchTasks ───────────────────────────────────────────────────────────────
const sampleTasks = [
  { id: 1, title: 'Fix login bug', completed: false },
  { id: 2, title: 'Add dark mode', completed: false },
  { id: 3, name: 'Deploy hotfix', completed: true },
];
assert.deepEqual(matchTasks(sampleTasks, 'login').map((t) => t.id), [1]);
assert.deepEqual(matchTasks(sampleTasks, 'FIX').map((t) => t.id), [1, 3]); // case-insensitive
assert.deepEqual(matchTasks(sampleTasks, 'dark mode').map((t) => t.id), [2]);
assert.deepEqual(matchTasks(sampleTasks, 'nonexistent'), []);

// ── nextStage ────────────────────────────────────────────────────────────────
const stages = [
  { id: 10, name: 'Backlog' },
  { id: 20, name: 'In Progress' },
  { id: 30, name: 'Review' },
  { id: 40, name: 'Done' },
];

// id-asc (no stageOrder)
assert.deepEqual(nextStage(stages, 10, null), { id: 20, name: 'In Progress' });
assert.deepEqual(nextStage(stages, 20, null), { id: 30, name: 'Review' });
assert.deepEqual(nextStage(stages, 30, null), { id: 40, name: 'Done' });
assert.equal(nextStage(stages, 40, null), null); // last stage → null
assert.equal(nextStage(stages, 999, null), null); // unknown → null

// with stageOrder (custom order: Done first, then Review)
const customOrder = ['Done', 'Review', 'In Progress', 'Backlog'];
assert.deepEqual(nextStage(stages, 40, customOrder), { id: 30, name: 'Review' }); // Done → Review
assert.deepEqual(nextStage(stages, 30, customOrder), { id: 20, name: 'In Progress' }); // Review → In Progress
assert.equal(nextStage(stages, 10, customOrder), null); // Backlog is last in custom order → null

// empty stages
assert.equal(nextStage([], 10, null), null);

// ── findTaskByRef / setStage / moveTask (offline, fake client) ────────────────
// Locks in the v0.3.1 fixes: (a) ticket→id resolves via the LIST endpoint, not the single-task
// GET (which returns the whole list, so a naive resolver picked the first task); (b) setStage
// sends a plain { stage } body; (c) moveTask always includes `project` (ProofHub 1301s without it).
{
  const calls = [];
  const fake = {
    tasks: async () => ({
      tasks: [
        { id: 111, ticket: '295461', title: 'first', stage: { id: 10, name: 'To-Do' } },
        { id: 222, ticket: '295622', title: 'second', stage: { id: 20, name: 'Done' } },
      ],
    }),
    updateTask: async (p, l, t, body) => { calls.push({ p, l, t, body }); return { ok: true }; },
  };

  // resolve by ticket and by internal id; a miss returns null (caller then errors loudly)
  assert.equal((await findTaskByRef(fake, 'P', 'L', '295622')).id, 222);   // by ticket
  assert.equal((await findTaskByRef(fake, 'P', 'L', 222)).id, 222);        // by internal id
  assert.equal((await findTaskByRef(fake, 'P', 'L', '295461')).ticket, '295461');
  assert.equal(await findTaskByRef(fake, 'P', 'L', '999999'), null);

  // setStage sends a plain { stage } body (NOT the move_task envelope) — the in-list 1301 fix
  await setStage(fake, 'P', 'L', 222, 30);
  assert.deepEqual(calls.at(-1).body, { stage: 30 });

  // moveTask always carries `project` (defaults to the source project) — the cross-list 1301 fix
  await moveTask(fake, 'P', 'L', 222, { listId: 'L2' });
  assert.deepEqual(calls.at(-1).body, { move_task: true, list_id: 'L2', id: 222, project: 'P' });
  await moveTask(fake, 'P', 'L', 222, { listId: 'L2', toProject: 'P2', stage: 5 });
  assert.deepEqual(calls.at(-1).body, { move_task: true, list_id: 'L2', id: 222, project: 'P2', stage: 5 });
}

// ── state round-trip (via PROOFHUB_STATE_PATH env) ───────────────────────────
const testStatePath = join(tmpdir(), `proofhub-selftest-state-${process.pid}.json`);
// Clean up any leftover from a previous run
if (existsSync(testStatePath)) unlinkSync(testStatePath);
process.env.PROOFHUB_STATE_PATH = testStatePath;
// Clear any env overrides that would interfere
delete process.env.PROOFHUB_PROJECT;
delete process.env.PROOFHUB_TODOLIST;

// Dynamic import AFTER setting env so state.js picks up the path override
const { loadState, saveState, clearState, statePath } = await import('../src/state.js');

// statePath() should honour the env override
assert.equal(statePath(), testStatePath);

// Empty state returns {}
assert.deepEqual(loadState(), {});

// saveState creates the file and shallow-merges
saveState({ project: 'p1', stageOrder: ['A', 'B'] });
assert.deepEqual(loadState(), { project: 'p1', stageOrder: ['A', 'B'] });

// saveState doesn't clobber unrelated keys
saveState({ todolist: 'tl1' });
const s1 = loadState();
assert.equal(s1.project, 'p1');
assert.equal(s1.todolist, 'tl1');
assert.deepEqual(s1.stageOrder, ['A', 'B']);

// PROOFHUB_PROJECT env wins over file
process.env.PROOFHUB_PROJECT = 'env-project';
const s2 = loadState();
assert.equal(s2.project, 'env-project'); // env wins
assert.equal(s2.todolist, 'tl1');        // file value preserved
delete process.env.PROOFHUB_PROJECT;

// clearState removes file → loadState returns {}
clearState();
assert.deepEqual(loadState(), {});
assert.ok(!existsSync(testStatePath), 'state file should be gone after clearState');

// ── MCP tools ─────────────────────────────────────────────────────────────────
// In-memory state for tool tests — avoids touching disk
let _memState = {};
const tools = buildTools(
  () => { throw new Error('should not call the client for list/schema checks'); },
  () => _memState
);
const names = tools.map((t) => t.name);

// All 16 expected tools are present
for (const expected of [
  // original 8
  'list_projects',
  'list_todolists',
  'list_tasks',
  'get_task',
  'create_task',
  'comment',
  'complete',
  'shard_to_story',
  // new 8
  'set_context',
  'get_context',
  'find_task',
  'reopen',
  'list_stages',
  'set_stage',
  'next_stage',
  'move_task',
]) {
  assert.ok(names.includes(expected), `missing tool: ${expected}`);
}

assert.equal(tools.length, 16, `expected 16 tools, got ${tools.length}`);

// Every tool has a name, description, and an object inputSchema.
for (const t of tools) {
  assert.ok(t.name && t.description, `tool ${t.name} missing metadata`);
  assert.equal(t.inputSchema.type, 'object');
  assert.equal(typeof t.handler, 'function');
}

// Task-scoped tools should have required: [] (context fallback — no required fields)
const taskScoped = [
  'list_tasks',
  'get_task',
  'create_task',
  'comment',
  'complete',
  'shard_to_story',
  'reopen',
  'set_stage',
  'next_stage',
  'move_task',
];
for (const toolName of taskScoped) {
  const tool = tools.find((t) => t.name === toolName);
  assert.ok(tool, `tool ${toolName} not found`);
  assert.deepEqual(tool.inputSchema.required, [], `${toolName} should have required: []`);
}

// ── get_context uses getState ───────────────────────────────────────
_memState = {};
const getCtxTool = tools.find((t) => t.name === 'get_context');
const emptyCtxResult = await getCtxTool.handler({});
assert.ok(emptyCtxResult.includes('No context'), `expected no-context message, got: ${emptyCtxResult}`);

_memState = { project: 'proj1', todolist: 'list1' };
const withCtxResult = await getCtxTool.handler({});
assert.ok(withCtxResult.includes('proj1'), `expected proj1 in context result, got: ${withCtxResult}`);

// ── CLI parse and commands ────────────────────────────────────────────────────
const { parse, commands } = await import('../src/cli.js');

// parse is exported and works
const parsed = parse(['move', '12', '--to-list', '9', '--to-project', '55']);
assert.equal(parsed._[0], 'move');
assert.equal(parsed._[1], '12');
assert.equal(parsed['to-list'], '9');
assert.equal(parsed['to-project'], '55');

// commands.use, stage, next, move are all functions
for (const name of ['use', 'stage', 'next', 'move']) {
  assert.equal(typeof commands[name], 'function', `commands.${name} should be a function`);
}

// use-list is accessible (quoted key)
assert.equal(typeof commands['use-list'], 'function', 'commands["use-list"] should be a function');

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
