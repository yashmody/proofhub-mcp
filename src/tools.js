// MCP tool definitions — thin wrappers over ProofHubClient, plus the BMAD sharder.
// getClient() is lazy so `tools/list` works without credentials; a tools/call without
// credentials returns a clear error instead of crashing the server.
import { asList } from './client.js';
import { shardToStory } from './bmad.js';

const one = (r) => (Array.isArray(r) ? r[0] : r);

// ProofHub quirk: GET accepts the human ticket number, mutations need the internal id.
async function internalId(c, project, todolist, ref) {
  try {
    const t = one(await c.task(project, todolist, ref));
    return t && t.id ? t.id : ref;
  } catch {
    return ref;
  }
}

const S = (props, required = []) => ({ type: 'object', properties: props, required });
const str = (description) => ({ type: 'string', description });

export function buildTools(getClient) {
  return [
    {
      name: 'proofhub_list_projects',
      description: 'List all ProofHub projects (id and title).',
      inputSchema: S({}),
      handler: async () => {
        const items = asList(await getClient().projects(), 'projects');
        return items.map((p) => `${p.id}  ${p.title || p.name}`).join('\n') || 'no projects';
      },
    },
    {
      name: 'proofhub_list_todolists',
      description: 'List the task lists (todolists) in a project.',
      inputSchema: S({ project: str('project id') }, ['project']),
      handler: async ({ project }) => {
        const items = asList(await getClient().todolists(project), 'todolists');
        return items.map((t) => `${t.id}  ${t.title || t.name}`).join('\n') || 'no todolists';
      },
    },
    {
      name: 'proofhub_list_tasks',
      description: 'List tasks in a todolist (completion flag, ticket number, title).',
      inputSchema: S({ project: str('project id'), todolist: str('todolist id') }, ['project', 'todolist']),
      handler: async ({ project, todolist }) => {
        const items = asList(await getClient().tasks(project, todolist), 'tasks');
        return (
          items
            .map((t) => `[${t.completed ? 'x' : ' '}] ${t.ticket || t.id}  ${t.title || t.name}`)
            .join('\n') || 'no tasks'
        );
      },
    },
    {
      name: 'proofhub_get_task',
      description: 'Get the full JSON of a single task (accepts the ticket number).',
      inputSchema: S({ project: str(), todolist: str(), task: str('ticket number or id') }, [
        'project',
        'todolist',
        'task',
      ]),
      handler: async ({ project, todolist, task }) =>
        JSON.stringify(one(await getClient().task(project, todolist, task)), null, 2),
    },
    {
      name: 'proofhub_create_task',
      description: 'Create a task in a todolist.',
      inputSchema: S(
        {
          project: str(),
          todolist: str(),
          title: str('task title'),
          description: str('optional description'),
          due: str('optional due date YYYY-MM-DD'),
        },
        ['project', 'todolist', 'title']
      ),
      handler: async ({ project, todolist, title, description, due }) => {
        const body = { title };
        if (description) body.description = description;
        if (due) body.due_date = due;
        const t = one(await getClient().createTask(project, todolist, body));
        return `Created task ${t?.id ?? ''}: ${title}`;
      },
    },
    {
      name: 'proofhub_comment',
      description: 'Add a comment to a task (resolves the internal id automatically).',
      inputSchema: S({ project: str(), todolist: str(), task: str('ticket number'), body: str('comment text') }, [
        'project',
        'todolist',
        'task',
        'body',
      ]),
      handler: async ({ project, todolist, task, body }) => {
        const c = getClient();
        const id = await internalId(c, project, todolist, task);
        await c.addComment(project, todolist, id, { content: body });
        return `Commented on task ${task}.`;
      },
    },
    {
      name: 'proofhub_complete',
      description: 'Mark a task complete (resolves the internal id automatically).',
      inputSchema: S({ project: str(), todolist: str(), task: str('ticket number') }, [
        'project',
        'todolist',
        'task',
      ]),
      handler: async ({ project, todolist, task }) => {
        const c = getClient();
        const id = await internalId(c, project, todolist, task);
        await c.updateTask(project, todolist, id, { completed: true });
        return `Marked task ${task} complete.`;
      },
    },
    {
      name: 'proofhub_shard_to_story',
      description:
        'BMAD: shard a ProofHub task into a self-contained story file (Context / Acceptance Criteria / Dev Notes / Tasks) a dev agent can act on without re-opening the ticket. Includes a suggested role + tier.',
      inputSchema: S({ project: str(), todolist: str(), task: str('ticket number') }, [
        'project',
        'todolist',
        'task',
      ]),
      handler: async ({ project, todolist, task }) => {
        const t = one(await getClient().task(project, todolist, task));
        return shardToStory(t, { project, todolist });
      },
    },
  ];
}
