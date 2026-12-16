import { pathToFileURL } from 'node:url';
import { createPool } from './db.js';
import { neonConnections } from './cloud-config.js';
import { migrate } from './migrate.js';
import { seed } from './seed.js';

export async function initializeCloud() {
  const urls = neonConnections(process.env.DATABASE_URL,process.env.DATABASE_URL_UNPOOLED);
  const direct = createPool(urls.direct);
  try { await migrate(direct); await seed(direct); }
  finally { await direct.end(); }
  const runtime = createPool(urls.pooled);
  try { await runtime.query('SELECT id FROM users LIMIT 1'); }
  finally { await runtime.end(); }
  console.log('Neon готов: схема применена, начальные данные сохранены, pooled-подключение проверено. Существующие пароли и прогресс не сбрасывались.');
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try { await initializeCloud(); }
  catch { console.error('Подготовка Neon не завершена. Проверьте обе строки подключения, доступ к БД и ADMIN_EMAIL/ADMIN_PASSWORD. Локальная БД не изменялась.'); process.exitCode=1; }
}
