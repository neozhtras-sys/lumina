import type { IncomingMessage } from 'node:http';

export function restoreApiPath(request: IncomingMessage) {
  const url = new URL(request.url ?? '/', 'https://internal.invalid');
  // Supports both original URLs and the rewritten function URL in Vercel/dev.
  if (url.pathname!=='/api' && url.pathname!=='/api/') return;
  const forwarded = url.searchParams.get('__lumina_path');
  if (forwarded === null) return;
  if (!/^[a-zA-Z0-9_/-]*$/.test(forwarded) || forwarded.includes('//')) throw new Error('Invalid API path');
  url.searchParams.delete('__lumina_path');
  request.url = `/api/${forwarded}${url.search}`;
}
