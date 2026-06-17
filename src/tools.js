// MCP tool definitions — thin wrappers over ProofHubClient, plus the BMAD sharder.
// getClient() is lazy so `tools/list` works without credentials; a tools/call without
// credentials returns a clear error instead of crashing the server.
import { asList, findTasksAcrossProject, findTaskByRef, stagesInProject, nextStage as nextStageHelper, moveTask, setStage } from './client.js';
import { loadState, saveState, clearState } from './state.js';
import { shardToStory } from './bmad.js';

const one = (r) => (Array.isArray(r) ? r[0] : r);

// ProofHub quirk: mutations need the internal id. The single-task GET does NOT reliably honour
// the human ticket number (it returns the whole list), so resolve via the list endpoint.
async function internalId(c, project, todolist, ref) {
  try {
    const t = await findTaskByRef(c, project, todolist, ref);
    return t && t.id != null ? t.id : ref;
  } catch {
    return ref;
  }
}

const S = (props, required = []) => ({ type: 'object', properties: props, required });
const str = (description) => ({ type: 'string', description });

/**
 * buildTools(getClient, getState?)
 * getState defaults to loadState so the server wires it automatically;
 * tests can pass a custom getState to avoid touching disk.
 */
export function buildTools(getClient, getState = loadState) {
  return [
    // ── Context tools ─────────────────────────────────────────────────────────
    {
      name: 'set_context',
      description: 'Save the current project and/or todolist as context so other tools can be called without explicit IDs. Also accepts an optional stageOrder (comma-separated stage names) to override the inferred board order.',
      inputSchema: S({
        project: str('project id to save as default context'),
        todolist: str('todolist id to save as default context'),
        stageOrder: str('optional comma-separated stage names to set custom board order, e.g. "Backlog,In Progress,Review,Done"'),
      }),
      handler: async ({ project, todolist, stageOrder }) => {
        const patch = {};
        if (project) patch.project = project;
        if (todolist) patch.todolist = todolist;
        if (stageOrder) patch.stageOrder = stageOrder.split(',').map((s) => s.trim()).filter(Boolean);
        if (Object.keys(patch).length === 0) return 'Nothing to save — provide project, todolist, or stageOrder.';
        saveState(patch);
        const parts = [];
        if (patch.project) parts.push(`project=${patch.project}`);
        if (patch.todolist) parts.push(`todolist=${patch.todolist}`);
        if (patch.stageOrder) parts.push(`stageOrder=[${patch.stageOrder.join(',')}]`);
        return `Context saved: ${parts.join(', ')}`;
      },
    },
    {
      name: 'get_context',
      description: 'Show the currently saved context (project, todolist, stageOrder).',
      inputSchema: S({}),
      handler: async () => {
        const ctx = getState();
        if (Object.keys(ctx).length === 0) return 'No context saved. Use set_context to save project/todolist.';
        const lines = [];
        if (ctx.project) lines.push(`project: ${ctx.project}`);
        if (ctx.todolist) lines.push(`todolist: ${ctx.todolist}`);
        if (ctx.stageOrder) lines.push(`stageOrder: ${ctx.stageOrder.join(' → ')}`);
        return lines.join('\n');
      },
    },

    // ── Original tools (with context fallback on task-scoped ones) ────────────
    {
      name: 'list_projects',
      description: 'List all ProofHub projects (id and title).',
      inputSchema: S({}),
      handler: async () => {
        const items = asList(await getClient().projects(), 'projects');
        return items.map((p) => `${p.id}  ${p.title || p.name}`).join('\n') || 'no projects';
      },
    },
    {
      name: 'list_todolists',
      description: 'List the task lists (todolists) in a project (defaults to context).',
      inputSchema: S({ project: str('project id (defaults to context)') }),
      handler: async ({ project } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        if (!proj) return 'Error: no project provided and no project in context. Use set_context first.';
        const items = asList(await getClient().todolists(proj), 'todolists');
        return items.map((t) => `${t.id}  ${t.title || t.name}`).join('\n') || 'no todolists';
      },
    },
    {
      name: 'list_tasks',
      description: 'List tasks in a todolist (completion flag, ticket number, title). project and todolist default to context.',
      inputSchema: S({
        project: str('project id (defaults to context)'),
        todolist: str('todolist id (defaults to context)'),
      }),
      handler: async ({ project, todolist } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        const list = todolist || ctx.todolist;
        if (!proj || !list) return 'Error: project and todolist are required (or set context with set_context).';
        const items = asList(await getClient().tasks(proj, list), 'tasks');
        return (
          items
            .map((t) => `[${t.completed ? 'x' : ' '}] ${t.ticket || t.id}  ${t.title || t.name}`)
            .join('\n') || 'no tasks'
        );
      },
    },
    {
      name: 'get_task',
      description: 'Get the full JSON of a single task (accepts the ticket number). project and todolist default to context.',
      inputSchema: S({
        project: str('project id (defaults to context)'),
        todolist: str('todolist id (defaults to context)'),
        task: str('ticket number or id'),
      }),
      handler: async ({ project, todolist, task } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        const list = todolist || ctx.todolist;
        if (!proj || !list || !task) return 'Error: task is required; project and todolist default to context.';
        const c = getClient();
        const found = await findTaskByRef(c, proj, list, task);
        if (!found) return `Task ${task} not found in todolist ${list}.`;
        return JSON.stringify(one(await c.task(proj, list, found.id)), null, 2);
      },
    },
    {
      name: 'create_task',
      description: 'Create a task in a todolist. project and todolist default to context.',
      inputSchema: S({
        project: str('project id (defaults to context)'),
        todolist: str('todolist id (defaults to context)'),
        title: str('task title'),
        description: str('optional description'),
        due: str('optional due date YYYY-MM-DD'),
      }),
      handler: async ({ project, todolist, title, description, due } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        const list = todolist || ctx.todolist;
        if (!proj || !list || !title) return 'Error: title is required; project and todolist default to context.';
        const body = { title };
        if (description) body.description = description;
        if (due) body.due_date = due;
        const t = one(await getClient().createTask(proj, list, body));
        return `Created task ${t?.id ?? ''}: ${title}`;
      },
    },
    {
      name: 'comment',
      description: 'Add a comment to a task (resolves the internal id automatically). project and todolist default to context.',
      inputSchema: S({
        project: str('project id (defaults to context)'),
        todolist: str('todolist id (defaults to context)'),
        task: str('ticket number'),
        body: str('comment text'),
      }),
      handler: async ({ project, todolist, task, body } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        const list = todolist || ctx.todolist;
        if (!proj || !list || !task || !body) return 'Error: task and body are required; project and todolist default to context.';
        const c = getClient();
        const id = await internalId(c, proj, list, task);
        await c.addComment(proj, list, id, { content: body });
        return `Commented on task ${task}.`;
      },
    },
    {
      name: 'complete',
      description: 'Mark a task complete (resolves the internal id automatically). project and todolist default to context.',
      inputSchema: S({
        project: str('project id (defaults to context)'),
        todolist: str('todolist id (defaults to context)'),
        task: str('ticket number'),
      }),
      handler: async ({ project, todolist, task } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        const list = todolist || ctx.todolist;
        if (!proj || !list || !task) return 'Error: task is required; project and todolist default to context.';
        const c = getClient();
        const id = await internalId(c, proj, list, task);
        await c.updateTask(proj, list, id, { completed: true });
        return `Marked task ${task} complete.`;
      },
    },
    {
      name: 'shard_to_story',
      description:
        'BMAD: shard a ProofHub task into a self-contained story file (Context / Acceptance Criteria / Dev Notes / Tasks) a dev agent can act on without re-opening the ticket. Includes a suggested role + tier. project and todolist default to context.',
      inputSchema: S({
        project: str('project id (defaults to context)'),
        todolist: str('todolist id (defaults to context)'),
        task: str('ticket number'),
      }),
      handler: async ({ project, todolist, task } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        const list = todolist || ctx.todolist;
        if (!proj || !list || !task) return 'Error: task is required; project and todolist default to context.';
        const t = one(await getClient().task(proj, list, task));
        return shardToStory(t, { project: proj, todolist: list });
      },
    },

    // ── New tools ─────────────────────────────────────────────────────────────
    {
      name: 'find_task',
      description: 'Search for tasks by title substring across all todolists in a project. project defaults to context.',
      inputSchema: S({
        text: str('substring to search for (case-insensitive)'),
        project: str('project id (defaults to context)'),
      }),
      handler: async ({ text, project } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        if (!proj || !text) return 'Error: text is required; project defaults to context.';
        const results = await findTasksAcrossProject(getClient(), proj, text);
        if (results.length === 0) return 'No matching tasks found.';
        return results
          .map((t) => {
            const stage = t.stage ? ` [${t.stage.name}]` : '';
            return `[${t.completed ? 'x' : ' '}] ${t.ticket || t.id}  ${t.title || t.name}${stage}  (list ${t._todolist})`;
          })
          .join('\n');
      },
    },
    {
      name: 'reopen',
      description: 'Reopen (un-complete) a task. project and todolist default to context.',
      inputSchema: S({
        project: str('project id (defaults to context)'),
        todolist: str('todolist id (defaults to context)'),
        task: str('ticket number'),
      }),
      handler: async ({ project, todolist, task } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        const list = todolist || ctx.todolist;
        if (!proj || !list || !task) return 'Error: task is required; project and todolist default to context.';
        const c = getClient();
        const id = await internalId(c, proj, list, task);
        await c.updateTask(proj, list, id, { completed: false });
        return `Reopened task ${task}.`;
      },
    },
    {
      name: 'list_stages',
      description: 'Discover and list the stages (board columns) in a project, ordered by id ascending. project defaults to context.',
      inputSchema: S({
        project: str('project id (defaults to context)'),
      }),
      handler: async ({ project } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        if (!proj) return 'Error: project is required (or set context with set_context).';
        const stages = await stagesInProject(getClient(), proj);
        if (stages.length === 0) return 'No stages found on this board (scan tasks on the board to discover stages).';
        const orderNote = ctx.stageOrder ? ` (custom order: ${ctx.stageOrder.join(' → ')})` : '';
        return stages.map((s) => `${s.id}  ${s.name}`).join('\n') + orderNote;
      },
    },
    {
      name: 'set_stage',
      description: 'Move a task to a specific stage (board column) by stage name or numeric id. project and todolist default to context.',
      inputSchema: S({
        project: str('project id (defaults to context)'),
        todolist: str('todolist id (defaults to context)'),
        task: str('ticket number'),
        stage: str('stage name or numeric stage id'),
      }),
      handler: async ({ project, todolist, task, stage } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        const list = todolist || ctx.todolist;
        if (!proj || !list || !task || !stage) return 'Error: task and stage are required; project and todolist default to context.';
        const c = getClient();
        let stageId = Number(stage);
        if (isNaN(stageId)) {
          const stages = await stagesInProject(c, proj);
          const found = stages.find((s) => s.name.toLowerCase() === String(stage).toLowerCase());
          if (!found) {
            const names = stages.map((s) => `${s.id} ${s.name}`).join(', ');
            return `Stage "${stage}" not found. Discovered: ${names || '(none)'}`;
          }
          stageId = found.id;
        }
        const id = await internalId(c, proj, list, task);
        await setStage(c, proj, list, id, stageId);
        return `Task ${task} moved to stage ${stage}.`;
      },
    },
    {
      name: 'next_stage',
      description: 'Automatically advance a task one stage forward on the board (inferred from stage ids; stageOrder context overrides order). project and todolist default to context.',
      inputSchema: S({
        project: str('project id (defaults to context)'),
        todolist: str('todolist id (defaults to context)'),
        task: str('ticket number'),
      }),
      handler: async ({ project, todolist, task } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        const list = todolist || ctx.todolist;
        if (!proj || !list || !task) return 'Error: task is required; project and todolist default to context.';
        const c = getClient();

        const t = await findTaskByRef(c, proj, list, task);
        if (!t) return `Task ${task} not found in todolist ${list}.`;
        const currentStage = t.stage;

        const stages = await stagesInProject(c, proj);
        if (stages.length === 0) return 'No stages found on this board.';
        if (stages.length === 1) return 'Only one stage found — cannot advance further.';

        const next = nextStageHelper(stages, currentStage ? currentStage.id : null, ctx.stageOrder);
        if (!next) {
          const name = currentStage ? currentStage.name : '(none)';
          return `Task ${task} is already at the final stage: ${name}`;
        }

        await setStage(c, proj, list, t.id, next.id);
        const fromName = currentStage ? currentStage.name : '(none)';
        return `Task ${task} advanced: ${fromName} → ${next.name}`;
      },
    },
    {
      name: 'move_task',
      description: 'Move a task to a different todolist (and optionally a different project). project and todolist default to context.',
      inputSchema: S({
        project: str('source project id (defaults to context)'),
        todolist: str('source todolist id (defaults to context)'),
        task: str('ticket number'),
        to_list: str('target todolist id'),
        to_project: str('optional target project id (if moving to another project)'),
      }),
      handler: async ({ project, todolist, task, to_list, to_project } = {}) => {
        const ctx = getState();
        const proj = project || ctx.project;
        const list = todolist || ctx.todolist;
        if (!proj || !list || !task || !to_list) return 'Error: task and to_list are required; project and todolist default to context.';
        const c = getClient();
        const id = await internalId(c, proj, list, task);
        await moveTask(c, proj, list, id, { listId: to_list, toProject: to_project });
        return `Task ${task} moved to list ${to_list}${to_project ? ` (project ${to_project})` : ''}.`;
      },
    },
  ];
}
