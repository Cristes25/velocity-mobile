/// <reference types="node" />
import * as fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';

import { nodeFetch } from '@/test-support/node-fetch';

/* eslint-disable @typescript-eslint/no-require-imports */
const { createServer, normalizeState } = require('../../../server/sync-server.js');
const { hashPassword, tokenDigest, verifyPassword } = require('../../../server/lib/auth.js');
/* eslint-enable @typescript-eslint/no-require-imports */

// Low scrypt cost keeps the suite fast; production hashes use N=2^17 (see server/lib/auth.js).
const FAST = { N: 1024, r: 8, p: 1, keyLen: 64 };
const PASSWORD = 'contraseña-sintética-1';

async function makeUsers() {
  return [
    { id: 'u-ana', username: 'ana.demo', displayName: 'Ana Demo', orgId: 'demo', password: await hashPassword(PASSWORD, FAST), createdAt: '' },
    { id: 'u-otro', username: 'otro.demo', displayName: 'Otra Org', orgId: 'otra', password: await hashPassword(PASSWORD, FAST), createdAt: '' },
  ];
}

interface Running {
  base: string;
  demo: ReturnType<typeof createServer>;
  clock: { t: number };
  close(): Promise<void>;
}

async function start(options: Record<string, unknown> = {}): Promise<Running> {
  const clock = { t: Date.parse('2026-12-03T12:00:00.000Z') };
  const demo = createServer({ users: await makeUsers(), now: () => clock.t, scryptParams: FAST, ...options });
  await new Promise<void>((r) => demo.server.listen(0, '127.0.0.1', () => r()));
  const port = (demo.server.address() as AddressInfo).port;
  return {
    base: `http://127.0.0.1:${port}`,
    demo,
    clock,
    close: () => new Promise((r) => demo.server.close(() => r())),
  };
}

async function call(base: string, p: string, init: { method?: string; body?: unknown; token?: string; headers?: Record<string, string>; raw?: string } = {}) {
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (init.body !== undefined || init.raw !== undefined) headers['Content-Type'] ??= 'application/json';
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  const res = await nodeFetch(`${base}${p}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.raw ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}

const login = (base: string, username = 'ana.demo', password = PASSWORD) =>
  call(base, '/auth/login', { method: 'POST', body: { username, password } });

const quotePayload = (id: string) => ({ id, reference: 'COT-TEST', customerName: 'Cliente sintético', costItems: [] });

describe('password hashing', () => {
  it('uses salted scrypt and verifies only the right password', async () => {
    const a = await hashPassword(PASSWORD, FAST);
    const b = await hashPassword(PASSWORD, FAST);
    expect(a.alg).toBe('scrypt');
    expect(a.hash).not.toBe(b.hash); // per-user salt
    expect(JSON.stringify(a)).not.toContain(PASSWORD);
    expect(await verifyPassword(PASSWORD, a)).toBe(true);
    expect(await verifyPassword('otra-contraseña', a)).toBe(false);
  });
});

describe('sync server: authentication and authorization', () => {
  let s: Running;
  beforeEach(async () => {
    s = await start();
  });
  afterEach(async () => {
    await s.close();
  });

  it('exposes /health without authentication or sensitive data', async () => {
    const r = await call(s.base, '/health');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, service: 'velocity-sync', api: 2 });
  });

  it('issues an expiring session and stores only the token digest', async () => {
    const r = await login(s.base);
    expect(r.status).toBe(200);
    expect(r.body.user).toEqual({ id: 'u-ana', username: 'ana.demo', displayName: 'Ana Demo', orgId: 'demo' });
    expect(Date.parse(r.body.expiresAt)).toBe(s.clock.t + 8 * 3600_000);
    const state = JSON.stringify(s.demo.store.state);
    expect(state).not.toContain(r.body.token);
    expect(s.demo.store.state.sessions[tokenDigest(r.body.token)].userId).toBe('u-ana');
  });

  it('rejects wrong passwords and unknown users with the same generic error', async () => {
    const wrong = await login(s.base, 'ana.demo', 'incorrecta-123');
    const unknown = await login(s.base, 'nadie.demo', 'incorrecta-123');
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('rate-limits repeated failed logins per account', async () => {
    for (let i = 0; i < 5; i++) expect((await login(s.base, 'ana.demo', `mala-${i}-xxxx`)).status).toBe(401);
    const blocked = await login(s.base, 'ana.demo', PASSWORD);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    s.clock.t += 16 * 60_000; // window elapsed
    expect((await login(s.base)).status).toBe(200);
  });

  it('rejects protected endpoints without a valid token', async () => {
    expect((await call(s.base, '/sync/pull?since=0')).status).toBe(401);
    expect((await call(s.base, '/sync/pull?since=0', { token: 'x'.repeat(43) })).status).toBe(401);
    expect((await call(s.base, '/sync/push', { method: 'POST', body: {} })).status).toBe(401);
  });

  it('expires sessions and revokes them on logout', async () => {
    const { token } = (await login(s.base)).body;
    expect((await call(s.base, '/auth/session', { token })).status).toBe(200);
    s.clock.t += 8 * 3600_000 + 1;
    const expired = await call(s.base, '/auth/session', { token });
    expect(expired.status).toBe(401);
    expect(expired.body.error).toBe('session_expired');

    const fresh = (await login(s.base)).body.token;
    expect((await call(s.base, '/auth/logout', { method: 'POST', token: fresh })).status).toBe(204);
    expect((await call(s.base, '/auth/session', { token: fresh })).status).toBe(401);
  });

  it('isolates records by organization (read and write)', async () => {
    const other = (await login(s.base, 'otro.demo')).body.token;
    const pull = await call(s.base, '/sync/pull?since=0', { token: other });
    expect(pull.status).toBe(200);
    expect(pull.body.changes).toEqual([]); // demo-org seed records are not visible

    const write = await call(s.base, '/sync/push', {
      method: 'POST',
      token: other,
      headers: { 'Idempotency-Key': 'op-x-1' },
      body: { opId: 'op-x-1', entity: 'quote', entityId: 'DEMO-Q-0001', baseVersion: 1, payload: quotePayload('DEMO-Q-0001') },
    });
    expect(write.status).toBe(403);
    expect((await call(s.base, '/entities/quote/DEMO-Q-0001', { token: other })).status).toBe(404);

    const own = (await login(s.base)).body.token;
    const mine = await call(s.base, '/sync/pull?since=0', { token: own });
    expect(mine.body.changes.length).toBe(6);
    expect(JSON.stringify(mine.body)).not.toContain('orgId');
  });

  it('validates requests (media type, JSON, size, operation, cursor)', async () => {
    const token = (await login(s.base)).body.token;
    expect((await call(s.base, '/auth/login', { method: 'POST', raw: '{}', headers: { 'Content-Type': 'text/plain' } })).status).toBe(415);
    expect((await call(s.base, '/auth/login', { method: 'POST', raw: '{nope' })).status).toBe(400);
    expect((await call(s.base, '/auth/login', { method: 'POST', body: { username: 'a', password: 'b' } })).status).toBe(400);
    const big = { opId: 'op-big', entity: 'quote', entityId: 'q-big', baseVersion: 0, payload: { ...quotePayload('q-big'), notes: 'x'.repeat(70_000) } };
    expect((await call(s.base, '/sync/push', { method: 'POST', token, headers: { 'Idempotency-Key': 'op-big' }, body: big })).status).toBe(413);
    const mismatch = { opId: 'op-1', entity: 'quote', entityId: 'q-1', baseVersion: 0, payload: quotePayload('q-2') };
    expect((await call(s.base, '/sync/push', { method: 'POST', token, headers: { 'Idempotency-Key': 'op-1' }, body: mismatch })).status).toBe(400);
    const badEntity = { ...mismatch, entity: 'user', payload: quotePayload('q-1') };
    expect((await call(s.base, '/sync/push', { method: 'POST', token, headers: { 'Idempotency-Key': 'op-1' }, body: badEntity })).status).toBe(400);
    expect((await call(s.base, '/sync/pull?since=-1', { token })).status).toBe(400);
  });

  it('does not serve demo controls on the public (tunnelled) listener', async () => {
    // Anonymous callers get 401 and authenticated ones 404: the controls simply do not exist here.
    expect((await call(s.base, '/demo/outage', { method: 'POST', body: { enabled: true } })).status).toBe(401);
    const token = (await login(s.base)).body.token;
    expect((await call(s.base, '/demo/outage', { method: 'POST', token, body: { enabled: true } })).status).toBe(404);
    expect((await call(s.base, '/demo/touch/quote/DEMO-Q-0001', { method: 'POST', token, body: {} })).status).toBe(404);
    expect(s.demo.offline.enabled).toBe(false);
    expect(s.demo.store.state.entities['quote:DEMO-Q-0001'].version).toBe(1);
    expect((await call(s.base, '/health')).status).toBe(200);
  });
});

describe('sync server: client address behind a trusted proxy (TRUST_PROXY)', () => {
  // Audit V-01: the proxy (ngrok) APPENDS the real client address to X-Forwarded-For;
  // everything to its left is supplied by the client and must never key the rate limit.
  const PROXY_SEEN_CLIENT = '203.0.113.7';
  let s: Running;
  afterEach(async () => {
    await s.close();
  });

  it('cannot be bypassed by rotating a spoofed X-Forwarded-For prefix', async () => {
    s = await start({ trustProxy: true, loginLimit: 3 });
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await call(s.base, '/auth/login', {
        method: 'POST',
        // Different usernames avoid the per-account limiter: only the per-IP limit is under test.
        body: { username: `spray${i}.demo`, password: 'incorrecta-123' },
        headers: { 'X-Forwarded-For': `198.51.100.${i}, ${PROXY_SEEN_CLIENT}` },
      });
      statuses.push(res.status);
    }
    expect(statuses).toEqual([401, 401, 401, 429, 429]);
  });

  it('keeps distinct real clients independent and ignores the header when not trusted', async () => {
    s = await start({ trustProxy: true, loginLimit: 1 });
    const as = (ip: string) =>
      call(s.base, '/auth/login', { method: 'POST', body: { username: 'nadie.demo', password: 'incorrecta-123' }, headers: { 'X-Forwarded-For': ip } });
    expect((await as('203.0.113.1')).status).toBe(401);
    expect((await as('203.0.113.2')).status).toBe(401);
    expect((await as('203.0.113.1')).status).toBe(429);
    await s.close();

    s = await start({ trustProxy: false, loginLimit: 1 });
    expect((await as('203.0.113.1')).status).toBe(401);
    expect((await as('203.0.113.2')).status).toBe(429); // same socket address: header ignored
  });
});

describe('sync server: persistence', () => {
  it('keeps records and sessions across a process restart, without plaintext tokens', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'velocity-server-'));
    const file = path.join(dir, 'state.json');
    try {
      const first = await start({ file });
      const { token } = (await login(first.base)).body;
      const push = await call(first.base, '/sync/push', {
        method: 'POST',
        token,
        headers: { 'Idempotency-Key': 'op-persist-1' },
        body: { opId: 'op-persist-1', entity: 'quote', entityId: 'q-persist', baseVersion: 0, payload: quotePayload('q-persist') },
      });
      expect(push.body).toEqual({ status: 'applied', version: 1 });
      await first.close();
      expect(fs.readFileSync(file, 'utf8')).not.toContain(token);

      const second = await start({ file });
      const pull = await call(second.base, '/sync/pull?since=0', { token });
      expect(pull.status).toBe(200);
      expect(pull.body.changes.some((c: { id: string }) => c.id === 'q-persist')).toBe(true);
      // Idempotency survives the restart too.
      const replay = await call(second.base, '/sync/push', {
        method: 'POST',
        token,
        headers: { 'Idempotency-Key': 'op-persist-1' },
        body: { opId: 'op-persist-1', entity: 'quote', entityId: 'q-persist', baseVersion: 0, payload: quotePayload('q-persist') },
      });
      expect(replay.body).toEqual({ status: 'duplicate', version: 1 });
      await second.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('upgrades a legacy state file without losing records', () => {
    const legacy = {
      seq: 1,
      entities: { 'quote:Q1': { entity: 'quote', id: 'Q1', version: 1, data: { id: 'Q1' } } },
      changes: [{ seq: 1, entity: 'quote', id: 'Q1' }],
      appliedOps: {},
      tokens: { plaintextLegacyToken: { createdAt: '' } },
    };
    const state = normalizeState(legacy);
    expect(state.entities['quote:Q1'].orgId).toBe('demo');
    expect(state.entities['quote:Q1'].data).toEqual({ id: 'Q1' });
    expect(state.tokens).toBeUndefined();
    expect(state.sessions).toEqual({});
  });
});
