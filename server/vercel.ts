import { attachDatabasePool } from '@vercel/functions';
import { createPool } from './db.js';
import { createApp } from './app.js';

// Lazy singleton: no listening port, interval, migrations or seed during a request.
let app: ReturnType<typeof createApp> | undefined;
export function getServerlessApp() {
  if (!app) {
    const pool = createPool();
    attachDatabasePool(pool);
    app = createApp(pool, { serveStatic: false, cookieSecure: true, trustProxy: true, sharedRateLimit: true });
  }
  return app;
}
