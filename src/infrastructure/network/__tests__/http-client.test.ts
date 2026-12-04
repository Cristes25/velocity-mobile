import { HttpClient } from '../http-client';

const response = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  ({
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (n: string) => headers[n] ?? null },
    json: async () => body,
  }) as unknown as Response;

/** Fetch that never settles until aborted (simulates a stalled server). */
const hanging: typeof fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  });

describe('HttpClient', () => {
  it('times out stalled requests and reports kind=timeout', async () => {
    const r = await new HttpClient('https://sync.example', hanging).request('/health', { timeoutMs: 20 });
    expect(r).toMatchObject({ ok: false, error: { kind: 'timeout' } });
  });

  it('reports cancellation separately from timeouts', async () => {
    const controller = new AbortController();
    const pending = new HttpClient('https://sync.example', hanging).request('/health', { signal: controller.signal, timeoutMs: 5000 });
    controller.abort();
    expect(await pending).toMatchObject({ ok: false, error: { kind: 'cancelled' } });
  });

  it('maps network failures to unreachable without throwing', async () => {
    const failing: typeof fetch = async () => {
      throw new TypeError('Network request failed');
    };
    expect(await new HttpClient('https://sync.example', failing).request('/health')).toMatchObject({ ok: false, error: { kind: 'unreachable' } });
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [409, 'conflict'],
    [429, 'rate_limited'],
    [500, 'server'],
    [503, 'server'],
    [400, 'http'],
  ])('maps HTTP %i to %s', async (status, kind) => {
    const client = new HttpClient('https://sync.example', async () => response(status, {}, { 'Retry-After': '30' }));
    const r = await client.request('/x');
    expect(r).toMatchObject({ ok: false, error: { kind, status } });
    if (kind === 'rate_limited' && !r.ok) expect(r.error.retryAfterSec).toBe(30);
  });

  it('rejects responses that are not JSON (e.g. a tunnel HTML page)', async () => {
    const html = { ...response(200), json: async () => JSON.parse('<html>') } as unknown as Response;
    expect(await new HttpClient('https://sync.example', async () => html).request('/health')).toMatchObject({
      ok: false,
      error: { kind: 'invalid_response' },
    });
  });

  it('sends the bearer token and idempotency key, never in the URL', async () => {
    let seen: { url: string; headers: Record<string, string> } | null = null;
    const spy: typeof fetch = async (input, init) => {
      seen = { url: String(input), headers: init?.headers as Record<string, string> };
      return response(200, { ok: true });
    };
    await new HttpClient('https://sync.example', spy).request('/sync/push', { method: 'POST', token: 'tok', idempotencyKey: 'op-1', body: {} });
    expect(seen!.url).toBe('https://sync.example/sync/push');
    expect(seen!.headers.Authorization).toBe('Bearer tok');
    expect(seen!.headers['Idempotency-Key']).toBe('op-1');
  });
});
