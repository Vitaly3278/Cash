/** Единая точка обращения к API. Никаких внешних запросов из браузера. */
export class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
    public kind: 'network' | 'validation' | 'conflict' | 'server',
  ) {
    super(message);
  }
}

export async function api<T>(path: string, options: RequestInit = {}, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    ...options,
    signal,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  }).catch((error: unknown) => {
    if (signal?.aborted) throw error;
    throw new RequestError(0, 'Не удалось связаться с приложением. Проверьте соединение и повторите действие.', 'network');
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null) as { detail?: string | { msg: string }[] } | null;
    const message = typeof detail?.detail === 'string'
      ? detail.detail
      : response.status === 422 ? 'Проверьте введённые данные.' : 'Не удалось выполнить действие. Повторите попытку.';
    throw new RequestError(response.status, message,
      response.status === 422 ? 'validation' : response.status === 404 || response.status === 409 ? 'conflict' : 'server');
  }
  return response.json() as Promise<T>;
}

export function post<T>(path: string, body: unknown, signal?: AbortSignal, headers?: HeadersInit): Promise<T> {
  return api<T>(path, { method: 'POST', body: JSON.stringify(body), headers }, signal);
}

export function put<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return api<T>(path, { method: 'PUT', body: JSON.stringify(body) }, signal);
}

export function del<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  return api<T>(path, { method: 'DELETE', body: body === undefined ? undefined : JSON.stringify(body) }, signal);
}
