// ProofHub CLI — `proofhub <command> [args] [--flags]`.
import { join } from 'node:path';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { ProofHubClient, asList } from './client.js';
import { saveConfig, requireConfig } from './config.js';

function parse(args) {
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

// ProofHub quirk: GET accepts the human "ticket" number, but mutations (PUT/POST) need the
// task's internal `id`. Resolve it so callers can always pass the friendly ticket number.
async function resolveTaskId(c, projectId, todolistId, ref) {
  try {
    const r = await c.task(projectId, todolistId, ref);
    const t = Array.isArray(r) ? r[0] : r;
    return t && t.id ? t.id : ref;
  } catch {
    return ref;
  }
}

const HELP = `proofhub — bring-your-own-key CLI for the ProofHub v3 API

  proofhub login --account <subdomain> --key <key> [--ua "App (email)"]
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

Config: env PROOFHUB_ACCOUNT / PROOFHUB_API_KEY override the file at ~/.config/proofhub/config.json`;

const commands = {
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
      console.log(`  [${done}] ${field(t, 'id')}  ${field(t, 'title', 'name')}`);
    }
  },

  async get(f) {
    const [projectId, todolistId, taskId] = f._;
    if (!taskId) throw new Error('usage: proofhub get <projectId> <todolistId> <taskId>');
    console.log(JSON.stringify(await client().task(projectId, todolistId, taskId), null, 2));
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
        const id = field(t, 'id');
        const title = field(t, 'title', 'name') || `task-${id}`;
        const file = join(out, `${cfg.account.split('.')[0]}-${id}-${slug(title)}.md`);
        if (existsSync(file) && !f.force) continue; // preserve TM's edits
        const brief = `---
id: ${id}
project: ${projectId}
todolist: ${tlId}
role: TBD            # TM: c0 | swe | devops | pb
tier: TBD            # TM: S | M | L
branch: feat/${slug(title)}
status: todo
gates: []
---

## Brief
${field(t, 'description') || title}

## Acceptance
- <observable outcomes>
- make verify-scoped green
- rv: APPROVE

## Notes
ProofHub task ${id} in project ${projectId} / todolist ${tlId}.
`;
        writeFileSync(file, brief);
        written++;
        console.log(`  wrote ${file}`);
      }
    }
    console.log(`sync: ${written} brief(s) written to ${out}/`);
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
