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
