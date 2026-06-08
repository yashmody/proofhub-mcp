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
    account: process.env.PROOFHUB_ACCOUNT || fileCfg.account,
    apiKey: process.env.PROOFHUB_API_KEY || fileCfg.apiKey,
    userAgent: process.env.PROOFHUB_USER_AGENT || fileCfg.userAgent,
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
    throw new Error(
      'ProofHub is not configured. Run `proofhub login --account <subdomain> --key <key>` ' +
        'or set PROOFHUB_ACCOUNT and PROOFHUB_API_KEY in the environment.'
    );
  }
  return cfg;
}
