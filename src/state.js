// Context state for the ProofHub CLI/MCP: project, todolist, stageOrder.
// Stored at ~/.config/proofhub/state.json (or PROOFHUB_STATE_PATH override).
// Resolution order for project/todolist: env > file.  State is never required —
// tools/commands fall back to explicit arguments when context is absent.
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
} from 'node:fs';

const STATE_DIR = join(homedir(), '.config', 'proofhub');

export function statePath() {
  return process.env.PROOFHUB_STATE_PATH || join(STATE_DIR, 'state.json');
}

/** Load state. Returns {} on any error. Env vars override project/todolist. Never throws. */
export function loadState() {
  let file = {};
  const p = statePath();
  if (existsSync(p)) {
    try {
      file = JSON.parse(readFileSync(p, 'utf8'));
    } catch {
      /* malformed → {} */
    }
  }
  // env overrides — only include keys that have a value
  const project = process.env.PROOFHUB_PROJECT || file.project;
  const todolist = process.env.PROOFHUB_TODOLIST || file.todolist;
  const out = {};
  if (project != null) out.project = project;
  if (todolist != null) out.todolist = todolist;
  if (file.stageOrder != null) out.stageOrder = file.stageOrder;
  return out;
}

/**
 * Shallow-merge patch into the persisted state (never clobbers other file keys).
 * Atomic write: tmp file + renameSync.  Mode 0600 (file), 0700 (dir) — matches config.js.
 */
export function saveState(patch) {
  const p = statePath();
  const dir = join(p, '..');
  mkdirSync(dir, { recursive: true, mode: 0o700 });

  // Read existing *file* state (not env-augmented) so env overrides don't pollute the file.
  let current = {};
  if (existsSync(p)) {
    try {
      current = JSON.parse(readFileSync(p, 'utf8'));
    } catch {
      /* malformed → start fresh */
    }
  }
  const next = { ...current, ...patch };
  const tmp = p + '.tmp';
  writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  renameSync(tmp, p);
}

/** Remove the state file entirely (clear all saved context). */
export function clearState() {
  const p = statePath();
  try {
    unlinkSync(p);
  } catch {
    /* already gone — that's fine */
  }
}

/**
 * Delete specific keys from the persisted state (without touching others).
 * keys: array of strings, e.g. ['project'] or ['todolist'] or ['stageOrder']
 */
export function unsetKeys(keys) {
  const p = statePath();
  let current = {};
  if (existsSync(p)) {
    try {
      current = JSON.parse(readFileSync(p, 'utf8'));
    } catch {
      /* malformed → treat as empty */
    }
  }
  for (const k of keys) delete current[k];
  if (Object.keys(current).length === 0) {
    // Nothing left — just remove the file
    try { unlinkSync(p); } catch { /* ok */ }
    return;
  }
  const dir = join(p, '..');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = p + '.tmp';
  writeFileSync(tmp, JSON.stringify(current, null, 2) + '\n', { mode: 0o600 });
  renameSync(tmp, p);
}
