// ProofHub CLI — `proofhub <command> [args] [--flags]`.
import { join } from 'node:path';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { ProofHubClient, asList, findTasksAcrossProject, findTaskByRef, stagesInProject, nextStage as nextStageHelper, moveTask, setStage } from './client.js';
import { saveConfig, requireConfig, loadConfig, configPath, NOT_CONFIGURED_HELP } from './config.js';
import { loadState, saveState, clearState, unsetKeys } from './state.js';
import { shardToStory } from './bmad.js';

export function parse(args) {
  const out = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) {
        out[key] = true;
      } else {
        out[key] = next;
        i++;
      }
    } else {
      out._.push(a);
    }
  }
  return out;
}

const slug = (s) =>
  String(s || 'task')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'task';

const field = (obj, ...keys) => {
  for (const k of keys) if (obj && obj[k] != null) return obj[k];
  return undefined;
};

function client() {
  return new ProofHubClient(requireConfig());
}

// ProofHub quirk: mutations (PUT/POST) need the task's internal `id`. The single-task GET does
// NOT reliably honour the human "ticket" number (it returns the whole list), so resolve the id
// via the list endpoint — callers can always pass the friendly ticket number.
async function resolveTaskId(c, projectId, todolistId, ref) {
  try {
    const t = await findTaskByRef(c, projectId, todolistId, ref);
    return t && t.id != null ? t.id : ref;
  } catch {
    return ref;
  }
}

// ── Context helpers ──────────────────────────────────────────────────────────

/**
 * Merge explicit flags over saved context.
 * f.project / f.todolist override state; missing keys fall through to saved state.
 */
function resolveCtx(f) {
  const ctx = loadState();
  return {
    project: f.project || ctx.project,
    todolist: f.todolist || ctx.todolist,
    stageOrder: ctx.stageOrder,
  };
}

/**
 * Same as resolveCtx but throws an actionable error when a required key is missing.
 * `need` is an array of key names: ['project'] | ['project','todolist'] etc.
 */
function requireCtx(f, need) {
  const ctx = resolveCtx(f);
  for (const key of need) {
    if (!ctx[key]) {
      const fix =
        key === 'project'
          ? 'Run `proofhub use <projectId>` or pass --project <id>'
          : 'Run `proofhub use-list <todolistId>` or pass --todolist <id>';
      throw new Error(`No ${key} in context. ${fix}`);
    }
  }
  return ctx;
}

// ── Help ─────────────────────────────────────────────────────────────────────

const HELP = `proofhub — bring-your-own-key CLI for the ProofHub v3 API

  proofhub login --account <subdomain> --key <key> [--ua "App (email)"]
  proofhub doctor                       diagnose config + auth (start here if it's not working)
  proofhub ping                         check auth (lists projects)
  proofhub projects [--json]
  proofhub todolists <projectId> [--json]
  proofhub tasks <projectId> <todolistId> [--json]
  proofhub get <projectId> <todolistId> <taskId> [--json]
  proofhub create <projectId> <todolistId> --title "..." [--description "..."] [--due YYYY-MM-DD]
  proofhub comment <projectId> <todolistId> <taskId> --body "..."
  proofhub complete <projectId> <todolistId> <taskId>
  proofhub sync --project <projectId> [--out backlog] [--force]
  proofhub push --project <id> --todolist <id> --task <id> [--complete] [--comment "..."]

Context commands (set a current project/list once, then skip the IDs):
  proofhub use <projectId>              save project to context
  proofhub use-list <todolistId>        save todolist to context
  proofhub status                       show current context
  proofhub unset [project|list|stages|all]  clear part or all of context
  proofhub lists [--project <id>]       list todolists in context project
  proofhub stages [--set "A,B,C"] [--project <id>]
                                        list stages (inferred); --set overrides order

Context-aware task commands (flags override context):
  proofhub add "<title>" [--list <id>] [--project <id>] [--description "..."] [--due YYYY-MM-DD]
  proofhub find "<text>" [--project <id>]   search tasks by title
  proofhub done <ticket> [--project <id>] [--todolist <id>]
  proofhub reopen <ticket> [--project <id>] [--todolist <id>]
  proofhub note <ticket> --body "..." [--project <id>] [--todolist <id>]
  proofhub stage <ticket> <stageName|id> [--project <id>] [--todolist <id>]
  proofhub next <ticket> [--project <id>] [--todolist <id>]
  proofhub move <ticket> --to-list <id> [--to-project <id>] [--project <id>] [--todolist <id>]

Config: env PROOFHUB_ACCOUNT / PROOFHUB_API_KEY override the file at ~/.config/proofhub/config.json
Context: env PROOFHUB_PROJECT / PROOFHUB_TODOLIST override ~/.config/proofhub/state.json`;

// ── Command handlers ─────────────────────────────────────────────────────────

export const commands = {
  help() {
    console.log(HELP);
  },

  async login(f) {
    const account = f.account || process.env.PROOFHUB_ACCOUNT;
    const apiKey = f.key || process.env.PROOFHUB_API_KEY;
    if (!account || !apiKey) throw new Error('login needs --account and --key (or the env vars)');
    const path = saveConfig({ account, apiKey, userAgent: f.ua });
    console.log(`Saved ProofHub config for "${account}" -> ${path}`);
  },

  // Diagnose configuration and connectivity in one shot — the first thing to run when the
  // MCP server or CLI "isn't working". Reports where each value resolved from, then makes a
  // real auth call so a wrong/expired key is caught (not just a present-but-invalid one).
  async doctor() {
    const cfg = loadConfig();
    console.log('ProofHub config check:');
    console.log(`  PROOFHUB_ACCOUNT : ${cfg.account ? `set (${cfg.account})` : 'MISSING'}`);
    console.log(`  PROOFHUB_API_KEY : ${cfg.apiKey ? `set (${cfg.apiKey.length} chars)` : 'MISSING'}`);
    console.log(`  config file      : ${configPath()}`);
    if (!cfg.account || !cfg.apiKey) {
      console.log('\n' + NOT_CONFIGURED_HELP);
      process.exitCode = 1;
      return;
    }
    try {
      const projects = asList(await client().projects(), 'projects');
      console.log(`\nOK — authenticated to ${cfg.account}. ${projects.length} project(s) visible.`);
    } catch (e) {
      console.log(`\nAuth FAILED: ${e.message}`);
      console.log('\nThe credentials reached ProofHub but were rejected. Double-check the');
      console.log('account subdomain and that the API key is current (ProofHub → avatar → Settings → API).');
      process.exitCode = 1;
    }
  },

  async ping() {
    const cfg = requireConfig();
    const projects = asList(await client().projects(), 'projects');
    console.log(`OK — authenticated to ${cfg.account}. ${projects.length} project(s) visible.`);
  },

  async projects(f) {
    const data = await client().projects();
    if (f.json) return console.log(JSON.stringify(data, null, 2));
    for (const p of asList(data, 'projects')) {
      console.log(`  ${field(p, 'id')}  ${field(p, 'title', 'name')}`);
    }
  },

  async todolists(f) {
    const [projectId] = f._;
    if (!projectId) throw new Error('usage: proofhub todolists <projectId>');
    const data = await client().todolists(projectId);
    if (f.json) return console.log(JSON.stringify(data, null, 2));
    for (const t of asList(data, 'todolists')) {
      console.log(`  ${field(t, 'id')}  ${field(t, 'title', 'name')}`);
    }
  },

  async tasks(f) {
    const [projectId, todolistId] = f._;
    if (!projectId || !todolistId)
      throw new Error('usage: proofhub tasks <projectId> <todolistId>');
    const data = await client().tasks(projectId, todolistId);
    if (f.json) return console.log(JSON.stringify(data, null, 2));
    for (const t of asList(data, 'tasks')) {
      const done = field(t, 'completed') ? 'x' : ' ';
      console.log(`  [${done}] ${field(t, 'ticket', 'id')}  ${field(t, 'title', 'name')}`);
    }
  },

  async get(f) {
    const [projectId, todolistId, taskId] = f._;
    if (!taskId) throw new Error('usage: proofhub get <projectId> <todolistId> <taskId>');
    const c = client();
    const found = await findTaskByRef(c, projectId, todolistId, taskId);
    if (!found) throw new Error(`Task ${taskId} not found in todolist ${todolistId}.`);
    console.log(JSON.stringify(await c.task(projectId, todolistId, found.id), null, 2));
  },

  async create(f) {
    const [projectId, todolistId] = f._;
    if (!projectId || !todolistId || !f.title) {
      throw new Error('usage: proofhub create <projectId> <todolistId> --title "..."');
    }
    const body = { title: f.title };
    if (f.description) body.description = f.description;
    if (f.due) body.due_date = f.due;
    const res = await client().createTask(projectId, todolistId, body);
    console.log(`Created task ${field(res, 'id') || ''}: ${f.title}`);
  },

  async comment(f) {
    const [projectId, todolistId, taskId] = f._;
    if (!taskId || !f.body) {
      throw new Error('usage: proofhub comment <projectId> <todolistId> <taskId> --body "..."');
    }
    const c = client();
    const id = await resolveTaskId(c, projectId, todolistId, taskId);
    await c.addComment(projectId, todolistId, id, { content: f.body });
    console.log(`Commented on task ${taskId}.`);
  },

  async complete(f) {
    const [projectId, todolistId, taskId] = f._;
    if (!taskId) throw new Error('usage: proofhub complete <projectId> <todolistId> <taskId>');
    const c = client();
    const id = await resolveTaskId(c, projectId, todolistId, taskId);
    await c.updateTask(projectId, todolistId, id, { completed: true });
    console.log(`Marked task ${taskId} complete.`);
  },

  async sync(f) {
    const projectId = f.project;
    if (!projectId) throw new Error('usage: proofhub sync --project <projectId> [--out backlog]');
    const out = f.out || 'backlog';
    const cfg = requireConfig();
    const c = client();
    mkdirSync(out, { recursive: true });
    let written = 0;
    for (const tl of asList(await c.todolists(projectId), 'todolists')) {
      const tlId = field(tl, 'id');
      for (const t of asList(await c.tasks(projectId, tlId), 'tasks')) {
        if (field(t, 'completed')) continue;
        const ref = field(t, 'ticket', 'id');
        const title = field(t, 'title', 'name') || `task-${ref}`;
        const file = join(out, `${cfg.account.split('.')[0]}-${ref}-${slug(title)}.md`);
        if (existsSync(file) && !f.force) continue; // preserve TM's edits
        // One canonical story shape — identical to the MCP `shard_to_story` tool (HTML
        // stripped, role/tier suggested) rather than a second template that drifts.
        writeFileSync(file, shardToStory(t, { project: projectId, todolist: tlId }));
        written++;
        console.log(`  wrote ${file}`);
      }
    }
    console.log(`sync: ${written} story file(s) written to ${out}/`);
  },

  async push(f) {
    const { project, todolist, task } = f;
    if (!project || !todolist || !task) {
      throw new Error(
        'usage: proofhub push --project <id> --todolist <id> --task <id> [--complete] [--comment "..."]'
      );
    }
    const c = client();
    const id = await resolveTaskId(c, project, todolist, task);
    if (f.comment) await c.addComment(project, todolist, id, { content: f.comment });
    if (f.complete) await c.updateTask(project, todolist, id, { completed: true });
    console.log(
      `push: task ${task} updated${f.complete ? ' (completed)' : ''}${f.comment ? ' (commented)' : ''}.`
    );
  },

  // ── Context management ──────────────────────────────────────────────────────

  async use(f) {
    const [projectId] = f._;
    if (!projectId) throw new Error('usage: proofhub use <projectId>');
    saveState({ project: projectId });
    console.log(`Context: project = ${projectId}`);
  },

  async 'use-list'(f) {
    const [todolistId] = f._;
    if (!todolistId) throw new Error('usage: proofhub use-list <todolistId>');
    saveState({ todolist: todolistId });
    console.log(`Context: todolist = ${todolistId}`);
  },

  async status() {
    const ctx = loadState();
    const envProject = process.env.PROOFHUB_PROJECT;
    const envList = process.env.PROOFHUB_TODOLIST;
    console.log('ProofHub context:');
    console.log(`  project  : ${ctx.project || '(not set)'}${envProject ? ' [env]' : ''}`);
    console.log(`  todolist : ${ctx.todolist || '(not set)'}${envList ? ' [env]' : ''}`);
    if (ctx.stageOrder) {
      console.log(`  stages   : ${ctx.stageOrder.join(' → ')}`);
    }
  },

  async unset(f) {
    const [what] = f._;
    if (!what || what === 'all') {
      clearState();
      console.log('Context cleared.');
    } else if (what === 'project') {
      unsetKeys(['project']);
      console.log('Context: project unset.');
    } else if (what === 'list') {
      unsetKeys(['todolist']);
      console.log('Context: todolist unset.');
    } else if (what === 'stages') {
      unsetKeys(['stageOrder']);
      console.log('Context: stageOrder unset.');
    } else {
      throw new Error('unset: expected project | list | stages | all');
    }
  },

  async lists(f) {
    const ctx = requireCtx(f, ['project']);
    const data = await client().todolists(ctx.project);
    for (const t of asList(data, 'todolists')) {
      console.log(`  ${field(t, 'id')}  ${field(t, 'title', 'name')}`);
    }
  },

  async stages(f) {
    const ctx = requireCtx(f, ['project']);
    const c = client();
    if (f.set) {
      const order = String(f.set).split(',').map((s) => s.trim()).filter(Boolean);
      saveState({ stageOrder: order });
      console.log(`Stage order saved: ${order.join(' → ')}`);
      return;
    }
    const discovered = await stagesInProject(c, ctx.project);
    if (discovered.length === 0) {
      console.log('No stages found (scan tasks on the board to discover stages).');
      return;
    }
    const order = ctx.stageOrder;
    if (order && order.length > 0) {
      console.log('Custom order (saved):');
      for (const name of order) {
        const s = discovered.find((d) => d.name.toLowerCase() === name.toLowerCase());
        console.log(`  ${s ? s.id : '?'}  ${name}`);
      }
    } else {
      console.log('Inferred order (id ascending):');
      for (const s of discovered) {
        console.log(`  ${s.id}  ${s.name}`);
      }
    }
  },

  // ── Context-aware task commands ─────────────────────────────────────────────

  async add(f) {
    const titleArg = f._[0];
    const title = f.title || titleArg;
    const ctx = requireCtx(f, ['project', 'todolist']);
    if (!title) throw new Error('usage: proofhub add "<title>" [--list <id>]');
    const project = f.project || ctx.project;
    const todolist = f.list || f.todolist || ctx.todolist;
    const body = { title };
    if (f.description) body.description = f.description;
    if (f.due) body.due_date = f.due;
    const res = await client().createTask(project, todolist, body);
    console.log(`Created task ${field(res, 'id') || ''}: ${title}`);
  },

  async find(f) {
    const [text] = f._;
    if (!text) throw new Error('usage: proofhub find "<text>"');
    const ctx = requireCtx(f, ['project']);
    const results = await findTasksAcrossProject(client(), ctx.project, text);
    if (results.length === 0) {
      console.log('No matching tasks found.');
      return;
    }
    for (const t of results) {
      const done = t.completed ? 'x' : ' ';
      const stage = t.stage ? ` [${t.stage.name}]` : '';
      console.log(`  [${done}] ${t.ticket || t.id}  ${t.title || t.name}${stage}  (list ${t._todolist})`);
    }
  },

  async done(f) {
    const [ticket] = f._;
    if (!ticket) throw new Error('usage: proofhub done <ticket>');
    const ctx = requireCtx(f, ['project', 'todolist']);
    const c = client();
    const id = await resolveTaskId(c, ctx.project, ctx.todolist, ticket);
    await c.updateTask(ctx.project, ctx.todolist, id, { completed: true });
    console.log(`Marked task ${ticket} complete.`);
  },

  async reopen(f) {
    const [ticket] = f._;
    if (!ticket) throw new Error('usage: proofhub reopen <ticket>');
    const ctx = requireCtx(f, ['project', 'todolist']);
    const c = client();
    const id = await resolveTaskId(c, ctx.project, ctx.todolist, ticket);
    await c.updateTask(ctx.project, ctx.todolist, id, { completed: false });
    console.log(`Reopened task ${ticket}.`);
  },

  async note(f) {
    const [ticket] = f._;
    if (!ticket || !f.body) throw new Error('usage: proofhub note <ticket> --body "..."');
    const ctx = requireCtx(f, ['project', 'todolist']);
    const c = client();
    const id = await resolveTaskId(c, ctx.project, ctx.todolist, ticket);
    await c.addComment(ctx.project, ctx.todolist, id, { content: f.body });
    console.log(`Commented on task ${ticket}.`);
  },

  async stage(f) {
    const [ticket, stageArg] = f._;
    if (!ticket || !stageArg) throw new Error('usage: proofhub stage <ticket> <stageName|id>');
    const ctx = requireCtx(f, ['project', 'todolist']);
    const c = client();

    // Resolve stage name → numeric id if needed
    let stageId = Number(stageArg);
    if (isNaN(stageId)) {
      const discovered = await stagesInProject(c, ctx.project);
      const found = discovered.find(
        (s) => s.name.toLowerCase() === String(stageArg).toLowerCase()
      );
      if (!found) {
        const names = discovered.map((s) => `${s.id} ${s.name}`).join('\n  ');
        throw new Error(
          `Stage "${stageArg}" not found. Discovered stages:\n  ${names || '(none)'}`
        );
      }
      stageId = found.id;
    }

    const id = await resolveTaskId(c, ctx.project, ctx.todolist, ticket);
    await setStage(c, ctx.project, ctx.todolist, id, stageId);
    console.log(`Task ${ticket} moved to stage ${stageArg}.`);
  },

  async next(f) {
    const [ticket] = f._;
    if (!ticket) throw new Error('usage: proofhub next <ticket>');
    const ctx = requireCtx(f, ['project', 'todolist']);
    const c = client();

    // Resolve the task (and its current stage) via the list endpoint
    const t = await findTaskByRef(c, ctx.project, ctx.todolist, ticket);
    if (!t) throw new Error(`Task ${ticket} not found in todolist ${ctx.todolist}.`);
    const currentStage = t.stage;

    // Discover all stages in the project
    const stages = await stagesInProject(c, ctx.project);
    if (stages.length === 0) {
      throw new Error('No stages found on this board.');
    }
    if (stages.length === 1) {
      throw new Error('Only one stage found — cannot advance further.');
    }

    const currentStageId = currentStage ? currentStage.id : null;
    const next = nextStageHelper(stages, currentStageId, ctx.stageOrder);
    if (!next) {
      const name = currentStage ? currentStage.name : '(none)';
      console.log(`Task ${ticket} is already at the final stage: ${name}`);
      return;
    }

    await setStage(c, ctx.project, ctx.todolist, t.id, next.id);
    const fromName = currentStage ? currentStage.name : '(none)';
    console.log(`Task ${ticket} advanced: ${fromName} → ${next.name}`);
  },

  async move(f) {
    const [ticket] = f._;
    const toList = f['to-list'];
    if (!ticket || !toList) throw new Error('usage: proofhub move <ticket> --to-list <id> [--to-project <id>]');
    const ctx = requireCtx(f, ['project', 'todolist']);
    const c = client();
    const id = await resolveTaskId(c, ctx.project, ctx.todolist, ticket);
    await moveTask(c, ctx.project, ctx.todolist, id, {
      listId: toList,
      toProject: f['to-project'],
    });
    console.log(`Task ${ticket} moved to list ${toList}${f['to-project'] ? ` (project ${f['to-project']})` : ''}.`);
  },
};

export async function run(argv) {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') return commands.help();
  const handler = commands[cmd];
  if (!handler) {
    console.error(`Unknown command: ${cmd}\n`);
    return commands.help();
  }
  await handler(parse(rest));
}
