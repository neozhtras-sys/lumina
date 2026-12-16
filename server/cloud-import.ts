import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parse } from 'dotenv';
import pg from 'pg';
import { createPool, poolConfig } from './db.js';
import { neonConnections } from './cloud-config.js';
import { copyDatabase } from './copy-database.js';

export async function importLocalDatabase() {
  const urls=neonConnections(process.env.DATABASE_URL,process.env.DATABASE_URL_UNPOOLED);
  const local=parse(readFileSync('.env'));
  if(!local.DATABASE_URL)throw new Error('В локальном .env отсутствует DATABASE_URL');
  const sourceUrl=new URL(local.DATABASE_URL);
  if(!['127.0.0.1','localhost','[::1]'].includes(sourceUrl.hostname)||sourceUrl.pathname!=='/lumina')throw new Error('Источник должен быть локальной рабочей БД lumina');
  const source=new pg.Pool(poolConfig(local.DATABASE_URL,{DB_SSL:local.DB_SSL??'false'}));
  const target=createPool(urls.direct);
  try {
    const counts=await copyDatabase(source,target);
    console.log('Копия сохранена в Neon одной транзакцией. Локальные данные не изменялись.');
    console.log(JSON.stringify(counts));
    console.log('Аккаунты сохраняют прежние пароли. Сессии и ограничения запросов не копировались; войдите заново. Пароль импортированного администратора остаётся прежним.');
  } finally { await Promise.all([source.end(),target.end()]); }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try { await importLocalDatabase(); }
  catch { console.error('Импорт не выполнен. Нужны работающая локальная БД lumina, корректный .env.neon.local и пустая целевая база Neon. Существующая целевая БД не перезаписывается.');process.exitCode=1; }
}
