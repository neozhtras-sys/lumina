export function neonConnections(pooled: string | undefined, direct: string | undefined) {
  if (!pooled || !direct) throw new Error('Заполните DATABASE_URL и DATABASE_URL_UNPOOLED в .env.neon.local');
  let runtime: URL, migration: URL;
  try { runtime = new URL(pooled); migration = new URL(direct); }
  catch { throw new Error('Строки подключения Neon должны быть PostgreSQL URL'); }
  for (const url of [runtime,migration]) {
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname.endsWith('.neon.tech') || !url.username || !url.password || url.pathname==='/') throw new Error('Нужны полные строки подключения из Neon Console');
  }
  if (!runtime.hostname.includes('-pooler.') || migration.hostname.includes('-pooler.')) throw new Error('DATABASE_URL — pooled; DATABASE_URL_UNPOOLED — direct (без -pooler)');
  if (runtime.hostname.replace('-pooler.','.')!==migration.hostname || runtime.pathname!==migration.pathname) throw new Error('Обе строки Neon должны указывать на одну ветку и одну базу');
  return { pooled, direct };
}
