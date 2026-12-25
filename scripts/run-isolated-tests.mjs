import { spawnSync } from 'node:child_process';

const ALLOWED_KEYS = ['PATH', 'HOME', 'TMPDIR', 'TEMP', 'TMP', 'USER', 'LANG', 'LC_ALL'];
const cleanEnv = {
  NODE_ENV: 'test',
  CI: 'true',
};

for (const key of ALLOWED_KEYS) {
  if (process.env[key] !== undefined) {
    cleanEnv[key] = process.env[key];
  }
}

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: node scripts/run-isolated-tests.mjs <command> [args...]');
  process.exit(1);
}

const result = spawnSync(args[0], args.slice(1), {
  stdio: 'inherit',
  env: cleanEnv,
  shell: process.platform === 'win32',
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
