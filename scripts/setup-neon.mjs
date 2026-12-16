import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const file = '.env.neon.local';
if (existsSync(file)) { console.log(`${file} уже существует; настройки сохранены.`); process.exit(0); }
const secret=()=>randomBytes(32).toString('base64url');
writeFileSync(file,[
  '# Только серверные секреты Neon. Не коммитьте файл и не вставляйте его в чат.',
  '# Скопируйте pooled и direct URL одной базы/ветки из Neon → Connect.',
  'DATABASE_URL=', 'DATABASE_URL_UNPOOLED=', 'DB_SSL=true', 'DB_POOL_MAX=5',
  'ADMIN_EMAIL=admin@lumina.local', 'ADMIN_NAME=Әкімші', `ADMIN_PASSWORD=${secret()}`,
  `CRON_SECRET=${secret()}`, 'COOKIE_SECURE=true', 'DEMO_ACCOUNTS=false',
  '# Необязательно: точный HTTPS origin своего сайта. Для первого деплоя оставьте пустым.',
  'PUBLIC_ORIGIN=', 'COURSE_SEED=true', '',
].join('\n'),{mode:0o600,flag:'wx'});
console.log(`Создан ${file}. Заполните две строки Neon; затем npm run cloud:init. Пароль первого облачного администратора — ADMIN_PASSWORD внутри файла.`);
