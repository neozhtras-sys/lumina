import type { IncomingMessage, ServerResponse } from 'node:http';
import { getServerlessApp } from '../server/vercel.js';
import { restoreApiPath } from '../server/vercel-request.js';

export default function handler(request: IncomingMessage, response: ServerResponse) {
  try { restoreApiPath(request); }
  catch {
    response.statusCode=400;
    response.setHeader('Content-Type','application/json; charset=utf-8');
    response.setHeader('Cache-Control','no-store');
    response.end(JSON.stringify({error:'Некорректный путь API'}));return;
  }
  try { return getServerlessApp()(request, response); }
  catch {
    response.statusCode = 503;
    response.setHeader('Content-Type','application/json; charset=utf-8');
    response.setHeader('Cache-Control','no-store');
    response.end(JSON.stringify({error:'Сервер не настроен. Проверьте DATABASE_URL и миграции.'}));
  }
}
