const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

let csrfToken: string | null = null;
let csrfRequest: Promise<string> | null = null;
export function invalidateCsrf() { csrfToken = null; csrfRequest = null; }

async function request(path: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(`${baseUrl}${path}`, { ...options, credentials: 'include' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('Не удалось связаться с сервером. Проверьте подключение и повторите попытку.', 0);
  }
}

async function getCsrf(): Promise<string> {
  if (csrfToken) return csrfToken;
  if (!csrfRequest) {
    csrfRequest = (async () => {
      const response = await request('/auth/csrf', { method: 'GET' });
      if (!response.ok) throw new ApiError('Не удалось создать защищённую сессию. Повторите попытку.', response.status);
      if (!response.headers.get('content-type')?.includes('application/json')) throw new ApiError('API недоступен. Убедитесь, что сервер приложения запущен.', 502);
      const data: { csrfToken?: string } = await response.json();
      if (!data.csrfToken) throw new ApiError('Сервер вернул некорректный токен сессии.', 502);
      csrfToken = data.csrfToken;
      return data.csrfToken;
    })().finally(() => { csrfRequest = null; });
  }
  return csrfRequest;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) headers.set('X-CSRF-Token', await getCsrf());
  let response = await request(path, { ...options, method, headers });
  const readResponse = async (value: Response) => {
    if (value.status === 204) return undefined;
    if (!value.headers.get('content-type')?.includes('application/json')) throw new ApiError('API недоступен или вернул некорректный ответ. Проверьте запуск сервера.', value.ok ? 502 : value.status);
    try { return await value.json(); }
    catch { throw new ApiError('Сервер вернул некорректный ответ. Повторите попытку.', 502); }
  };
  let data = await readResponse(response);
  // Another tab may have rotated the cookie, or an anonymous session may have expired.
  // A rejected CSRF request has not performed the mutation, so it is safe to retry once.
  if (response.status === 403 && /csrf|сессия устарела/i.test(data?.error || '') && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    invalidateCsrf();
    headers.set('X-CSRF-Token', await getCsrf());
    response = await request(path, { ...options, method, headers });
    data = await readResponse(response);
  }
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') {
      invalidateCsrf();
      window.dispatchEvent(new CustomEvent('lumina:unauthorized'));
    }
    if (response.status === 403 && /csrf|сессия устарела/i.test(data?.error || '')) invalidateCsrf();
    throw new ApiError(data?.error || `Ошибка сервера (${response.status}). Повторите попытку.`, response.status);
  }
  if (['/auth/login', '/auth/register', '/auth/logout'].includes(path)) invalidateCsrf();
  return data as T;
}
