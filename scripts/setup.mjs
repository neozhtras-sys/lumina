import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
if (existsSync('.env')) { console.log('.env уже существует; настройки и пароли сохранены.'); process.exit(0); }
const secret = () => randomBytes(24).toString('base64url');
const dbPassword = secret();
writeFileSync('.env', [
  '# Локальные секреты. Файл игнорируется Git и Docker build.',
  `POSTGRES_PASSWORD=${secret()}`,
  `APP_DB_PASSWORD=${dbPassword}`,
  `DATABASE_URL=postgresql://lumina:${dbPassword}@127.0.0.1:55432/lumina`,
  `TEST_DATABASE_URL=postgresql://lumina:${dbPassword}@127.0.0.1:55432/lumina_test`,
  'ADMIN_EMAIL=admin@lumina.local',
  'ADMIN_NAME=Әкімші',
  `ADMIN_PASSWORD=${secret()}`,
  '',
  '# Демо-аккаунты для проверки ролей. На публичном сервере поставьте false.',
  'DEMO_ACCOUNTS=true',
  'DEMO_PASSWORD=LuminaDemo2026!',
  'HOST=0.0.0.0', 'PORT=3000',
  '# Только для локальной сети по HTTP. Для публичного HTTPS установите true.',
  'COOKIE_SECURE=false', 'PUBLIC_ORIGIN=', 'DB_SSL=false',
  '',
].join('\n'), { mode: 0o600, flag: 'wx' });
console.log('Создан .env с уникальными паролями БД и администратора. Логин: admin@lumina.local. Пароль администратора находится в ADMIN_PASSWORD внутри .env.');
console.log('Демо-аккаунты: student@demo.lumina, teacher@demo.lumina, admin@demo.lumina — пароль LuminaDemo2026! (DEMO_PASSWORD в .env).');
