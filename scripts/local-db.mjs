import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { config } from 'dotenv';
import pg from 'pg';
config({ quiet: true });
const root = process.cwd();
const runtime = path.resolve(root, '.runtime');
const data = path.join(runtime, 'postgres');
const bin = process.env.PG_BIN ?? (process.platform === 'win32' ? 'C:\\Program Files\\PostgreSQL\\18\\bin' : '');
const executable = name => bin ? path.join(bin, name + (process.platform === 'win32' ? '.exe' : '')) : name;
function run(name, args, options = {}) {
  const result = spawnSync(executable(name), args, { encoding: 'utf8', windowsHide: true, stdio: 'inherit', timeout: 30000, ...options });
  if (result.error) throw new Error(`${name}: ${result.error.message}. Установите PostgreSQL либо используйте Docker Compose; путь к bin можно задать в PG_BIN.`);
  if (result.status !== 0) throw new Error(`${name}: ${result.stderr || result.stdout}`);
  return result.stdout || '';
}
function isRunning() {
  if (!existsSync(path.join(data, 'PG_VERSION'))) return false;
  const result = spawnSync(executable('pg_ctl'), ['-D', data, 'status'], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  if (result.error) throw new Error(`pg_ctl: ${result.error.message}`);
  if (result.status === 0) return true;
  if (result.status === 3) return false;
  throw new Error(`Не удалось проверить локальный PostgreSQL: ${result.stderr || result.stdout}`);
}
if (!process.env.POSTGRES_PASSWORD || !process.env.APP_DB_PASSWORD) throw new Error('Сначала выполните npm run setup.');
mkdirSync(runtime, { recursive: true });
const action = process.argv[2] ?? 'start';
if (action === 'stop') {
  if (isRunning()) console.log(run('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']));
  else console.log('Локальный PostgreSQL уже остановлен.');
  process.exit(0);
}
if (action !== 'start') throw new Error('Используйте start или stop.');
if (!existsSync(path.join(data, 'PG_VERSION'))) {
  const pwfile = path.join(runtime, 'init-password.tmp');
  writeFileSync(pwfile, process.env.POSTGRES_PASSWORD + '\n', { mode: 0o600 });
  try { console.log(run('initdb', ['-D', data, '-U', 'postgres', '--encoding=UTF8', '--locale=C', '--auth=scram-sha-256', `--pwfile=${pwfile}`])); }
  finally { unlinkSync(pwfile); }
}
if (!isRunning()) console.log(run('pg_ctl', ['-D', data, '-l', path.join(runtime, 'postgres.log'), '-o', '-h 127.0.0.1 -p 55432', '-w', 'start']));
const admin = new pg.Client({ host: '127.0.0.1', port: 55432, database: 'postgres', user: 'postgres', password: process.env.POSTGRES_PASSWORD });
await admin.connect();
try {
  if (!(await admin.query("SELECT 1 FROM pg_roles WHERE rolname='lumina'")).rowCount) {
    const statement = await admin.query("SELECT format('CREATE ROLE lumina LOGIN PASSWORD %L', $1::text) AS sql", [process.env.APP_DB_PASSWORD]);
    await admin.query(statement.rows[0].sql);
  }
  for (const database of ['lumina', 'lumina_test']) {
    if (!(await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [database])).rowCount) await admin.query(`CREATE DATABASE ${database} OWNER lumina`);
  }
  console.log('PostgreSQL: 127.0.0.1:55432. Базы lumina и lumina_test готовы. Другие установленные кластеры не изменялись.');
} finally { await admin.end(); }
