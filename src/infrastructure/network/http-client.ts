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
  | 'unauthorized'
  | 'forbidden'
  | 'rate_limited'
  /** 5xx: the server was reached but failed. */
  | 'server'
  | 'invalid_response';

export interface NetworkError {
  readonly kind: NetworkErrorKind;
  readonly status?: number;
  readonly message: string;
  /** Parsed JSON body for 409 responses (server's current version). */
  readonly body?: unknown;
  /** Seconds suggested by Retry-After (429). */
  readonly retryAfterSec?: number;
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
  constructor(
    private readonly baseUrl: string,
    private readonly fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  ) {}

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
      // Development tunnels (ngrok) may answer browser-like clients with an HTML
      // interstitial; this header asks for the API response instead. Harmless elsewhere.
      headers['ngrok-skip-browser-warning'] = '1';

      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      });

      if (response.status === 409) {
        let body: unknown;
        try {
          body = await response.json();
        } catch {
          body = undefined;
        }
        return { ok: false, error: { kind: 'conflict', status: 409, message: 'Conflicto de versión con el servidor.', body } };
      }
      if (response.status === 401) {
        return { ok: false, error: { kind: 'unauthorized', status: 401, message: 'Sesión no válida o expirada.' } };
      }
      if (response.status === 403) {
        return { ok: false, error: { kind: 'forbidden', status: 403, message: 'No tiene permiso sobre este registro.' } };
      }
      if (response.status === 429) {
        const retry = Number(response.headers.get('Retry-After'));
        return {
          ok: false,
          error: {
            kind: 'rate_limited',
            status: 429,
            message: 'Demasiados intentos. Espere un momento.',
            retryAfterSec: Number.isFinite(retry) && retry > 0 ? retry : undefined,
          },
        };
      }
      if (response.status >= 500) {
        return { ok: false, error: { kind: 'server', status: response.status, message: `Error del servidor (${response.status}).` } };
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
