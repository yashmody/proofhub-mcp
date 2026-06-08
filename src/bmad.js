// BMAD layer — shard a ProofHub task into a self-contained "story file".
// BMAD's signature move is killing context-loss: the story embeds everything a dev agent
// needs to act WITHOUT going back to the source. We emit that format from a ProofHub task,
// with a light role/tier suggestion the orchestrator (TM) confirms or overrides.

const ROLE_HINTS = [
  [/auth|sso|totp|login|encrypt|secret|security|tls|token|session|cert/i, 'swe', 'L'],
  [/migrat|alembic|postgres|database|deploy|infra|\bci\b|cron|nginx|apache/i, 'devops', 'M'],
  [/content|course|module|quiz|feed|copy|prose|runbook|article|chapter/i, 'c0', 'M'],
  [/cms|directus|admin|frontend|\bspa\b|\bapi\b|endpoint|backend|search|bookmark|profile/i, 'swe', 'M'],
  [/plugin|skill|\bmcp\b|tooling|\bcli\b|harness|script/i, 'pb', 'M'],
];

function suggest(text) {
  for (const [re, role, tier] of ROLE_HINTS) if (re.test(text)) return { role, tier };
  return { role: 'TBD', tier: 'M' };
}

const stripHtml = (s) =>
  String(s || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const slug = (s) =>
  String(s || 'task')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'task';

export function shardToStory(task, ctx = {}) {
  const ref = task.ticket || task.id;
  const title = task.title || task.name || `task-${ref}`;
  const desc = stripHtml(task.description);
  const { role, tier } = suggest(`${title} ${desc}`);
  const project = ctx.project ?? task.project?.id ?? '';
  const todolist = ctx.todolist ?? task.list?.id ?? '';

  return `---
id: ${ref}
proofhub_internal_id: ${task.id}
project: ${project}
todolist: ${todolist}
role: ${role}        # c0 | swe | devops | pb — TM confirms
tier: ${tier}        # S=Haiku | M=Sonnet | L=Opus — TM confirms
branch: feat/${ref}-${slug(title)}
status: todo
---

# ${title}

## Story
The team needs: **${title}**.

## Context (embedded — act on this without re-opening the ticket)
${desc || '_No description on the ticket — TM to enrich before dispatch._'}

> Source: ProofHub task ${ref} (internal id ${task.id})${project ? `, project ${project}` : ''}${todolist ? `, todolist ${todolist}` : ''}.

## Acceptance Criteria
- [ ] <observable outcome — fill in>
- [ ] \`make verify-scoped\` green
- [ ] rv: APPROVE

## Dev Notes
- Suggested owner: **${role}** (tier ${tier}) — TM confirms or overrides.
- Files likely touched / constraints / gotchas: <fill in>

## Tasks / Subtasks
- [ ] <step 1>
- [ ] <step 2>
`;
}
