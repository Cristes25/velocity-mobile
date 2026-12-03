/**
 * The only place that performs network I/O (CLAUDE.md rule 1 and rule 2).
 * Every call is wrapped in try/catch and resolves to a Result: callers decide
 * the local-database fallback; no network exception escapes uncontrolled.
 */
export type NetworkErrorKind =
  | 'offline'
  | 'timeout'
  | 'cancelled'
  | 'unreachable'
  | 'http'
  | 'conflict'
  | 'invalid_response';

export interface NetworkError {
  readonly kind: NetworkErrorKind;
  readonly status?: number;
  readonly message: string;
}

export type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: NetworkError };

export interface RequestOptions {
  readonly method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  readonly body?: unknown;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly idempotencyKey?: string;
  readonly token?: string;
}

const DEFAULT_TIMEOUT_MS = 8000;

export class HttpClient {
  constructor(private readonly baseUrl: string) {}

  async request<T>(path: string, options: RequestOptions = {}): Promise<Result<T>> {
    if (!path.startsWith('/')) {
      return { ok: false, error: { kind: 'invalid_response', message: 'Ruta de API inválida.' } };
    }

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const onExternalAbort = () => controller.abort();
    if (options.signal?.aborted) controller.abort();
    options.signal?.addEventListener('abort', onExternalAbort);

    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';
      if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
      if (options.token) headers.Authorization = `Bearer ${options.token}`;

      const response = await fetch(`${this.baseUrl}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      });

      if (response.status === 409) {
        return { ok: false, error: { kind: 'conflict', status: 409, message: 'Conflicto de versión con el servidor.' } };
      }
      if (!response.ok) {
        return {
          ok: false,
          error: { kind: 'http', status: response.status, message: `El servidor respondió ${response.status}.` },
        };
      }
      if (response.status === 204) return { ok: true, value: undefined as T };

      try {
        return { ok: true, value: (await response.json()) as T };
      } catch {
        return { ok: false, error: { kind: 'invalid_response', message: 'Respuesta del servidor no válida.' } };
      }
    } catch {
      if (timedOut) return { ok: false, error: { kind: 'timeout', message: 'El servidor no respondió a tiempo.' } };
      if (options.signal?.aborted) return { ok: false, error: { kind: 'cancelled', message: 'Solicitud cancelada.' } };
      return { ok: false, error: { kind: 'unreachable', message: 'No se pudo conectar con el servidor.' } };
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
