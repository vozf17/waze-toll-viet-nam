import {readFile, writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const configPath = 'wrangler.local.jsonc';
const databaseId = process.env.D1_DATABASE_ID?.trim();
if (!databaseId || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(databaseId)) {
  throw new Error('Set D1_DATABASE_ID to the production D1 database UUID.');
}

const config = JSON.parse(await readFile('wrangler.jsonc', 'utf8'));
config.d1_databases[0].database_id = databaseId;
await writeFile(configPath, JSON.stringify(config, null, 2) + '\n');

const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const commands = [['deploy']];
if (!process.argv.includes('--skip-migrations')) {
  commands.unshift(['d1', 'migrations', 'apply', 'DB', '--remote']);
}
for (const args of commands) {
  const run = spawnSync(process.execPath, [wrangler, ...args, '--config', configPath], {
    stdio: 'inherit',
    env: {...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false'},
  });
  if (run.error) throw run.error;
  if (run.status !== 0) process.exit(run.status ?? 1);
}
