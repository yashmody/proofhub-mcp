// Thin ProofHub v3 REST client. Auth via X-API-KEY (NOT Bearer). Required User-Agent.
// Built-in throttle (~25 req / 10s) + Retry-After backoff on HTTP 429.
const DEFAULT_UA = 'proofhub-cli (proofhub-cli@users.noreply.github.com)';
const MIN_INTERVAL_MS = 420; // 25 requests / 10s ≈ one per 0.4s; pad to be safe
const MAX_RETRIES = 3;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class ProofHubClient {
  constructor({ account, apiKey, userAgent } = {}) {
    if (!account || !apiKey) throw new Error('ProofHubClient needs { account, apiKey }');
    const host = account.includes('.') ? account : `${account}.proofhub.com`;
    this.baseUrl = `https://${host}/api/v3`;
    this.apiKey = apiKey;
    this.userAgent = userAgent || DEFAULT_UA;
    this._last = 0;
  }

  async _throttle() {
    const wait = this._last + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    this._last = Date.now();
  }

  async request(method, path, body) {
    const url = `${this.baseUrl}/${String(path).replace(/^\//, '')}`;
    const headers = {
      'X-API-KEY': this.apiKey,
      'User-Agent': this.userAgent,
      Accept: 'application/json',
    };
    const init = { method, headers };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    for (let attempt = 0; ; attempt++) {
      await this._throttle();
      const res = await fetch(url, init);
      if (res.status === 429 && attempt < MAX_RETRIES) {
        const retry = Number(res.headers.get('retry-after')) || 2 ** attempt;
        await sleep(retry * 1000);
        continue;
      }
      const text = await res.text();
      let data;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      if (!res.ok) {
        const msg =
          data && typeof data === 'object' && data.message
            ? data.message
            : `${res.status} ${res.statusText}`;
        throw new Error(`ProofHub ${method} /${path} -> ${msg}`);
      }
      // ProofHub returns some errors as HTTP 200 with a {code, message} envelope —
      // surface them as errors instead of reporting a failed write as success.
      if (
        data &&
        typeof data === 'object' &&
        !Array.isArray(data) &&
        data.message &&
        Number(data.code) >= 1000
      ) {
        throw new Error(`ProofHub ${method} /${path} -> ${data.message} (code ${data.code})`);
      }
      return data;
    }
  }

  // ── Resources ───────────────────────────────────────────────────────────────
  projects() {
    return this.request('GET', 'projects');
  }
  project(id) {
    return this.request('GET', `projects/${id}`);
  }
  todolists(projectId) {
    return this.request('GET', `projects/${projectId}/todolists`);
  }
  tasks(projectId, todolistId) {
    return this.request('GET', `projects/${projectId}/todolists/${todolistId}/tasks`);
  }
  task(projectId, todolistId, taskId) {
    return this.request('GET', `projects/${projectId}/todolists/${todolistId}/tasks/${taskId}`);
  }
  createTask(projectId, todolistId, body) {
    return this.request('POST', `projects/${projectId}/todolists/${todolistId}/tasks`, body);
  }
  updateTask(projectId, todolistId, taskId, body) {
    return this.request(
      'PUT',
      `projects/${projectId}/todolists/${todolistId}/tasks/${taskId}`,
      body
    );
  }
  addComment(projectId, todolistId, taskId, body) {
    return this.request(
      'POST',
      `projects/${projectId}/todolists/${todolistId}/tasks/${taskId}/comments`,
      body
    );
  }
}

// Normalise list responses — ProofHub may return an array or a wrapped object.
export function asList(data, key) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data[key])) return data[key];
  if (data && Array.isArray(data.data)) return data.data;
  return data ? [data] : [];
}

// ── Stage / find helpers (pure or thin network wrappers) ──────────────────────

/**
 * Case-insensitive substring match on a task's title or name.
 * Returns true if the task matches `text`.
 */
export function matchTasks(tasks, text) {
  const needle = String(text).toLowerCase();
  return tasks.filter((t) => {
    const haystack = String(t.title || t.name || '').toLowerCase();
    return haystack.includes(needle);
  });
}

/**
 * Search for tasks whose title contains `text` across all todolists in a project.
 * Sequential (throttle-safe).  Capped at maxLists todolists.
 */
export async function findTasksAcrossProject(client, project, text, { maxLists = 25 } = {}) {
  const lists = asList(await client.todolists(project), 'todolists').slice(0, maxLists);
  const results = [];
  for (const tl of lists) {
    const tlId = tl.id;
    const tasks = asList(await client.tasks(project, tlId), 'tasks');
    for (const t of matchTasks(tasks, text)) {
      results.push({ ...t, _todolist: tlId });
    }
  }
  return results;
}

/**
 * Resolve a task by its human ticket number OR internal id, via the LIST endpoint.
 * ProofHub's single-task GET (`GET …/tasks/{ref}`) does NOT honour a ticket number on every
 * board — it returns the whole collection, so callers that trusted it silently resolved to the
 * first task. The list endpoint is reliable, so we match against it. Returns the full task
 * object (with its internal `id` and current `stage`), or null if no task matches.
 */
export async function findTaskByRef(client, project, todolist, ref) {
  const tasks = asList(await client.tasks(project, todolist), 'tasks');
  const s = String(ref);
  return tasks.find((t) => String(t.ticket) === s || String(t.id) === s) || null;
}

/**
 * Collect distinct stages from all tasks in the project.
 * Returns [{id, name}] sorted by id ascending (best-effort board order).
 * Capped at maxLists todolists.
 */
export async function stagesInProject(client, project, { maxLists = 25 } = {}) {
  const lists = asList(await client.todolists(project), 'todolists').slice(0, maxLists);
  const seen = new Map(); // id -> name
  for (const tl of lists) {
    const tasks = asList(await client.tasks(project, tl.id), 'tasks');
    for (const t of tasks) {
      if (t.stage && t.stage.id != null) {
        seen.set(t.stage.id, t.stage.name || String(t.stage.id));
      }
    }
  }
  return [...seen.entries()]
    .sort(([a], [b]) => a - b)
    .map(([id, name]) => ({ id, name }));
}

/**
 * Pure helper: given ordered stages [{id,name}], the currentStageId, and an optional
 * stageOrder (array of names that overrides id-ascending order), return the next stage
 * object or null if already at the last stage.
 */
export function nextStage(stages, currentStageId, stageOrder) {
  if (!stages || stages.length === 0) return null;

  let ordered;
  if (stageOrder && stageOrder.length > 0) {
    // Map names to stage objects; only include names that appear in discovered stages.
    const byName = new Map(stages.map((s) => [String(s.name).toLowerCase(), s]));
    ordered = stageOrder
      .map((n) => byName.get(String(n).toLowerCase()))
      .filter(Boolean);
    // Append any stages not in stageOrder (discovered but not listed) at the end.
    const inOrder = new Set(ordered.map((s) => s.id));
    for (const s of stages) {
      if (!inOrder.has(s.id)) ordered.push(s);
    }
  } else {
    // Default: id-ascending
    ordered = [...stages].sort((a, b) => a.id - b.id);
  }

  const idx = ordered.findIndex((s) => s.id === currentStageId);
  if (idx === -1 || idx === ordered.length - 1) return null;
  return ordered[idx + 1];
}

/**
 * Move a task to another list (and optionally another project) — a board move.
 * ProofHub's move endpoint requires `project` in the body whenever `move_task:true`; omitting it
 * returns HTTP-200 `{code:1301}` "Invalid request". Default it to the source project so a
 * same-project, cross-list move works; override with the target project when moving across.
 * Body: { move_task: true, list_id, project, id, [stage] }
 */
export async function moveTask(client, project, todolist, taskId, { listId, stage, toProject } = {}) {
  const body = { move_task: true, list_id: listId, id: taskId, project: toProject != null ? toProject : project };
  if (stage != null) body.stage = stage;
  return client.updateTask(project, todolist, taskId, body);
}

/**
 * Change a task's stage (board column) in place. A plain update with just `{ stage }` is accepted
 * by ProofHub and performs a real transition (verified live, both directions); it also tolerates a
 * same-stage no-op. The move-shaped body (`move_task:true`) is the WRONG tool here — without a
 * `project` field it returns HTTP-200 `{code:1301}` "Invalid request", and even with `project` it
 * rejects a move to the stage the task is already in.
 */
export async function setStage(client, project, todolist, taskId, stageId) {
  return client.updateTask(project, todolist, taskId, { stage: stageId });
}
