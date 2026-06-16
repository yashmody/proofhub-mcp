// Config resolution for the ProofHub CLI. Bring-your-own-key: the package never ships a
// key. Resolution order: env (PROOFHUB_ACCOUNT / PROOFHUB_API_KEY) > config file
// (~/.config/proofhub/config.json). `proofhub login` writes the config file (chmod 600).
import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const CONFIG_DIR = join(homedir(), '.config', 'proofhub');
const CONFIG_FILE = join(CONFIG_DIR, 'config.json');

export function configPath() {
  return CONFIG_FILE;
}

// One actionable message, shared by the CLI, the `doctor` verb, and the MCP server so a
// misconfigured user always gets the same directions (including from inside Claude Code,
// where it surfaces as the tool-call error text).
export const NOT_CONFIGURED_HELP = [
  'ProofHub is not configured — no API credentials reached the server.',
  '',
  'Claude Code (recommended): add this to the project .claude/settings.local.json',
  '(gitignored) and FULLY restart Claude Code, or run /proofhub:setup —',
  '  "env": { "PROOFHUB_ACCOUNT": "<subdomain>", "PROOFHUB_API_KEY": "<key>" }',
  'A shell `export` in ~/.zshrc is NOT seen when Claude Code launches from the macOS',
  'Dock/Finder, so ${PROOFHUB_API_KEY} resolves empty — use the env block instead.',
  '',
  'Terminal/CLI: `proofhub login --account <subdomain> --key <key>`',
  '  (writes ~/.config/proofhub/config.json, chmod 600), or export the two vars first.',
  '',
  'Get a key: ProofHub → your avatar → Settings → API. Verify with `proofhub doctor`.',
].join('\n');

// Treat blank strings and unexpanded "${VAR}" placeholders as "not set". The plugin's
// .mcp.json injects credentials as ${PROOFHUB_ACCOUNT} / ${PROOFHUB_API_KEY}; when those
// vars are absent from Claude Code's own process environment the placeholder can arrive
// empty or as the literal "${PROOFHUB_API_KEY}". Either is NOT a real key — passing it to
// ProofHub yields "WRONG ACCESS TOKEN (code 1001)". Dropping it here lets the config file
// fallback (or a clean not-configured error) take over instead.
const clean = (v) => {
  if (typeof v !== 'string') return v == null ? undefined : v;
  const t = v.trim();
  if (!t || /^\$\{[^}]*\}$/.test(t)) return undefined;
  return t;
};

export function loadConfig() {
  let fileCfg = {};
  if (existsSync(CONFIG_FILE)) {
    try {
      fileCfg = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
    } catch {
      /* ignore a malformed file; env can still satisfy */
    }
  }
  return {
    account: clean(process.env.PROOFHUB_ACCOUNT) || clean(fileCfg.account),
    apiKey: clean(process.env.PROOFHUB_API_KEY) || clean(fileCfg.apiKey),
    userAgent: clean(process.env.PROOFHUB_USER_AGENT) || clean(fileCfg.userAgent),
  };
}

export function saveConfig({ account, apiKey, userAgent }) {
  mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  const body = JSON.stringify({ account, apiKey, userAgent }, null, 2);
  writeFileSync(CONFIG_FILE, body + '\n', { mode: 0o600 });
  return CONFIG_FILE;
}

export function requireConfig() {
  const cfg = loadConfig();
  if (!cfg.account || !cfg.apiKey) {
    throw new Error(NOT_CONFIGURED_HELP);
  }
  return cfg;
}
