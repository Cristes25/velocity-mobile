/// <reference types="node" />
import type { AddressInfo } from 'node:net';

import { MutableObservable } from '@/core/observable';
import { LocalStore } from '@/data/local-store';
import { LocalQuoteRepository } from '@/data/repositories/local-repositories';
import { AuthService } from '@/data/sync/auth-service';
import { MAX_ATTEMPTS, SyncEngine } from '@/data/sync/sync-engine';
import { EMPTY_QUOTE_DETAILS } from '@/domain/entities';
import { runMigrations } from '@/infrastructure/db/migrations';
import type { ConnectivityState } from '@/infrastructure/network/connectivity-service';
import { HttpClient, type RequestOptions, type Result } from '@/infrastructure/network/http-client';
import { SessionStore } from '@/infrastructure/security/session-store';
import type { SecureKeyValue } from '@/infrastructure/storage/secure-kv';
import { nodeFetch } from '@/test-support/node-fetch';
import { createNodeSqlite, NodeAesGcmCipher } from '@/test-support/node-sqlite';

/* eslint-disable @typescript-eslint/no-require-imports */
const { createServer } = require('../../../server/sync-server.js');
const { hashPassword } = require('../../../server/lib/auth.js');
/* eslint-enable @typescript-eslint/no-require-imports */

const FAST = { N: 1024, r: 8, p: 1, keyLen: 64 };
const PASSWORD = 'contraseña-sintética-1';

const memoryKv = (): SecureKeyValue => {
  const map = new Map<string, string>();
  return {
    getItem: async (k) => map.get(k) ?? null,
    setItem: async (k, v) => void map.set(k, v),
    deleteItem: async (k) => void map.delete(k),
  };
};

let n = 0;
const newId = () => `10000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const clock = { now: () => new Date().toISOString() };
const input = {
  details: EMPTY_QUOTE_DETAILS,
  customerName: 'Cliente sintético',
  origin: 'Managua',
  destination: 'León',
  mode: 'local' as const,
  currency: 'USD' as const,
  salePriceMinor: 10000,
  costItems: [{ id: 'c1', label: 'Reparto', amountMinor: 6000 }],
  notes: '',
};

async function setup({ signIn = true, serverClock = { t: Date.now() } } = {}) {
  const users = [
    { id: 'u-ana', username: 'ana.demo', displayName: 'Ana Demo', orgId: 'demo', password: await hashPassword(PASSWORD, FAST) },
    { id: 'u-beto', username: 'beto.demo', displayName: 'Beto Demo', orgId: 'demo', password: await hashPassword(PASSWORD, FAST) },
  ];
  const demo = createServer({ seed: true, users, scryptParams: FAST, now: () => serverClock.t });
  await new Promise<void>((r) => demo.server.listen(0, '127.0.0.1', () => r()));
  const port = (demo.server.address() as AddressInfo).port;
  const db = createNodeSqlite();
  await runMigrations(db);
  const local = new LocalStore(db, new NodeAesGcmCipher(), clock, newId);
  const connectivity = new MutableObservable<ConnectivityState>({ isConnected: true, type: 'WIFI' });
  const http = new HttpClient(`http://127.0.0.1:${port}`, nodeFetch);
  const session = new SessionStore(memoryKv());
  const engine = new SyncEngine(local, http, session, connectivity, () => () => undefined);
  const auth = new AuthService(http, session);
  if (signIn) {
    const r = await auth.login('ana.demo', PASSWORD);
    if (!r.ok) throw new Error(r.message);
  }
  return { demo, port, local, engine, connectivity, session, auth, serverClock, quotes: new LocalQuoteRepository(local) };
}

describe('SyncEngine against the demo server', () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    ctx = await setup();
  });
  afterEach(async () => {
    ctx.engine.stop();
    await new Promise((r) => ctx.demo.server.close(r));
  });

  it('keeps writes queued while offline and pushes them after reconnecting', async () => {
    ctx.connectivity.set({ isConnected: false, type: 'NONE' });
    const quote = await ctx.quotes.create(input);
    await ctx.engine.run();
    expect(ctx.engine.getState().phase).toBe('offline');
    expect((await ctx.local.operationCounts()).pending).toBe(1);

    ctx.connectivity.set({ isConnected: true, type: 'WIFI' });
    await ctx.engine.run();
    expect(ctx.engine.getState().phase).toBe('idle');
    expect((await ctx.local.operationCounts()).pending).toBe(0);
    expect((await ctx.quotes.getById(quote.id))?.syncedVersion).toBe(1);
    expect(ctx.demo.store.state.entities[`quote:${quote.id}`].version).toBe(1);
  });

  it('pushes several offline changes to the same quote in order, preserving Quote Studio fields', async () => {
    ctx.connectivity.set({ isConnected: false, type: 'NONE' });
    const quote = await ctx.quotes.create(input);
    await ctx.quotes.update(quote.id, {
      ...input,
      customerName: 'Cliente sintético editado',
      // Phase 2: FOB is a sea-only Incoterm and no Incoterm applies to local transport,
      // so the edited quote is maritime (the fixture used to combine 'local' + FOB).
      mode: 'sea',
      details: { ...EMPTY_QUOTE_DETAILS, incoterm: 'FOB', freeDays: 7, commodity: 'Repuestos' },
      costItems: [{ id: 'c1', category: 'freight', label: 'Flete', amountMinor: 6000, saleMinor: 10000 }],
    });
    await ctx.quotes.changeStatus(quote.id, 'sent');
    expect((await ctx.local.operationCounts()).pending).toBe(3);

    ctx.connectivity.set({ isConnected: true, type: 'WIFI' });
    await ctx.engine.run();
    expect((await ctx.local.operationCounts()).pending).toBe(0);
    const remote = ctx.demo.store.state.entities[`quote:${quote.id}`];
    expect(remote.version).toBe(3);
    expect(remote.data.status).toBe('sent');
    expect(remote.data.customerName).toBe('Cliente sintético editado');
    expect(remote.data.details).toMatchObject({ incoterm: 'FOB', freeDays: 7, commodity: 'Repuestos' });
    expect((await ctx.quotes.getById(quote.id))?.syncedVersion).toBe(3);
  });

  it('pulls synthetic demo data from the server', async () => {
    await ctx.engine.run();
    const quotes = await ctx.quotes.list();
    expect(quotes.filter((q) => q.isDemoData).length).toBeGreaterThanOrEqual(3);
  });

  it('treats a server outage as recoverable and keeps local data', async () => {
    ctx.demo.offline.enabled = true;
    await ctx.quotes.create(input);
    await ctx.engine.run();
    expect(ctx.engine.getState().phase).toBe('server_unreachable');
    expect((await ctx.local.operationCounts()).pending).toBe(1);
    ctx.demo.offline.enabled = false;
    await ctx.engine.run();
    expect((await ctx.local.operationCounts()).pending).toBe(0);
  });

  it('is idempotent: replaying an applied operation does not apply it twice', async () => {
    const quote = await ctx.quotes.create(input);
    const [op] = (await ctx.local.listOperations()).items;
    await ctx.engine.run();
    const token = (await ctx.session.getToken()) ?? '';
    const replay = await new HttpClient(`http://127.0.0.1:${ctx.port}`, nodeFetch).request<{ status: string }>('/sync/push', {
      method: 'POST',
      token,
      idempotencyKey: op.id,
      body: { opId: op.id, entity: 'quote', entityId: quote.id, baseVersion: 0, payload: op.payload },
    });
    expect(replay.ok && replay.value.status).toBe('duplicate');
    expect(ctx.demo.store.state.entities[`quote:${quote.id}`].version).toBe(1);
  });

  it('detects conflicts, keeps the local change, and resolves by rebasing', async () => {
    const quote = await ctx.quotes.create(input);
    await ctx.engine.run();
    // Another user edits the same record on the server.
    expect(ctx.demo.control.touch('quote', quote.id)).toBe(2);
    await ctx.quotes.update(quote.id, { ...input, notes: 'Cambio local' });
    await ctx.engine.run();
    const [conflict] = (await ctx.local.listOperations()).items;
    expect(conflict.status).toBe('conflict');
    expect((await ctx.quotes.getById(quote.id))?.notes).toBe('Cambio local'); // nothing discarded

    expect(await ctx.engine.resolveConflict(conflict.id, 'keep-local')).toBe(true);
    await ctx.engine.run();
    expect((await ctx.local.operationCounts()).conflicts).toBe(0);
    const server = ctx.demo.store.state.entities[`quote:${quote.id}`];
    expect(server.version).toBe(3);
    expect(server.data.notes).toBe('Cambio local');
  });

  it('reports the server outage as server_unreachable when the process is down', async () => {
    await ctx.quotes.create(input);
    await new Promise((r) => ctx.demo.server.close(r));
    await ctx.engine.run();
    expect(ctx.engine.getState().phase).toBe('server_unreachable');
    expect((await ctx.local.operationCounts()).pending).toBe(1);
    await new Promise<void>((r) => ctx.demo.server.listen(ctx.port, '127.0.0.1', () => r()));
    await ctx.engine.run();
    expect(ctx.engine.getState().phase).toBe('idle');
    expect((await ctx.local.operationCounts()).pending).toBe(0);
  });
});

describe('SyncEngine sessions and authorization', () => {
  const contexts: Awaited<ReturnType<typeof setup>>[] = [];
  const make = async (opts?: Parameters<typeof setup>[0]) => {
    const c = await setup(opts);
    contexts.push(c);
    return c;
  };
  afterEach(async () => {
    for (const c of contexts.splice(0)) {
      c.engine.stop();
      await new Promise((r) => c.demo.server.close(r));
    }
  });

  it('never transmits without a session and keeps the queue', async () => {
    const ctx = await make({ signIn: false });
    await ctx.quotes.create(input);
    await ctx.engine.run();
    expect(ctx.engine.getState().phase).toBe('auth_required');
    expect((await ctx.local.operationCounts()).pending).toBe(1);
    expect(Object.keys(ctx.demo.store.state.entities)).toHaveLength(6); // seed only

    const r = await ctx.auth.login('ana.demo', PASSWORD);
    expect(r.ok).toBe(true);
    await ctx.engine.sessionChanged();
    await ctx.engine.run();
    expect(ctx.engine.getState().phase).toBe('idle');
    expect((await ctx.local.operationCounts()).pending).toBe(0);
  });

  it('rejects wrong credentials without storing anything', async () => {
    const ctx = await make({ signIn: false });
    const r = await ctx.auth.login('ana.demo', 'incorrecta-123');
    expect(r).toMatchObject({ ok: false, reason: 'invalid_credentials' });
    expect(await ctx.session.getSession()).toBeNull();
    expect(await ctx.session.getWorkspaceOwner()).toBeNull();
  });

  it('keeps pending work when the session expires and resumes after signing in again', async () => {
    const serverClock = { t: Date.now() };
    const ctx = await make({ serverClock });
    await ctx.engine.run();
    serverClock.t += 9 * 3600_000; // server-side expiry (8 h TTL)
    await ctx.quotes.create(input);
    await ctx.engine.run();
    expect(ctx.engine.getState().phase).toBe('auth_required');
    expect(await ctx.session.getSession()).toBeNull(); // expired token discarded
    expect((await ctx.local.operationCounts()).pending).toBe(1); // nothing lost

    expect((await ctx.auth.login('ana.demo', PASSWORD)).ok).toBe(true);
    await ctx.engine.sessionChanged();
    await ctx.engine.run();
    expect((await ctx.local.operationCounts()).pending).toBe(0);
  });

  it('refuses a different account on a device that belongs to another user', async () => {
    const ctx = await make();
    await ctx.auth.logout();
    await ctx.quotes.create(input);
    const other = await ctx.auth.login('beto.demo', PASSWORD);
    expect(other).toMatchObject({ ok: false, reason: 'workspace_mismatch' });
    expect(await ctx.session.getSession()).toBeNull();
    expect((await ctx.session.getWorkspaceOwner())?.username).toBe('ana.demo');
    // The rejected session was revoked on the server as well.
    expect(Object.keys(ctx.demo.store.state.sessions)).toHaveLength(0);
    await ctx.engine.run();
    expect(ctx.engine.getState().phase).toBe('auth_required');
    expect((await ctx.local.operationCounts()).pending).toBe(1);
  });

  it('logout revokes the server session but keeps local data', async () => {
    const ctx = await make();
    await ctx.quotes.create(input);
    const token = await ctx.session.getToken();
    await ctx.auth.logout();
    expect(await ctx.session.getToken()).toBeNull();
    const probe = await new HttpClient(`http://127.0.0.1:${ctx.port}`, nodeFetch).request('/auth/session', { token: token ?? '' });
    expect(!probe.ok && probe.error.kind).toBe('unauthorized');
    expect(await ctx.quotes.list()).toHaveLength(1);
  });
});

/** Scripted transport for failure modes that are hard to produce with a real server. */
function scripted(handler: (path: string, options: RequestOptions) => Result<unknown> | Promise<Result<unknown>>) {
  const calls: string[] = [];
  return {
    calls,
    request: async <T,>(path: string, options: RequestOptions = {}): Promise<Result<T>> => {
      calls.push(`${options.method ?? 'GET'} ${path}`);
      return (await handler(path, options)) as Result<T>;
    },
  };
}

describe('SyncEngine failure handling (scripted transport)', () => {
  async function local() {
    const db = createNodeSqlite();
    await runMigrations(db);
    const store = new LocalStore(db, new NodeAesGcmCipher(), clock, newId);
    const session = new SessionStore(memoryKv());
    const account = { userId: 'u-ana', username: 'ana.demo', displayName: 'Ana', orgId: 'demo' };
    await session.saveSession({ ...account, token: 't'.repeat(43), expiresAt: new Date(Date.now() + 3600_000).toISOString() });
    await session.setWorkspaceOwner(account);
    const connectivity = new MutableObservable<ConnectivityState>({ isConnected: true, type: 'WIFI' });
    return { store, session, connectivity, quotes: new LocalQuoteRepository(store) };
  }
  const ok = <T,>(value: T): Result<T> => ({ ok: true, value });

  it('reports a timeout distinctly and keeps the operation', async () => {
    const l = await local();
    await l.quotes.create(input);
    const http = scripted(() => ({ ok: false, error: { kind: 'timeout', message: '' } }));
    const engine = new SyncEngine(l.store, http, l.session, l.connectivity, () => () => undefined);
    await engine.run();
    expect(engine.getState().phase).toBe('timeout');
    expect((await l.store.operationCounts()).pending).toBe(1);
    engine.stop();
  });

  it('does not contact the server when the device is offline', async () => {
    const l = await local();
    l.connectivity.set({ isConnected: false, type: 'NONE' });
    const http = scripted(() => ok({ ok: true }));
    const engine = new SyncEngine(l.store, http, l.session, l.connectivity, () => () => undefined);
    await engine.run();
    expect(engine.getState().phase).toBe('offline');
    expect(http.calls).toEqual([]);
    engine.stop();
  });

  it('retries server errors with bounded backoff, then marks the operation failed (no infinite loop)', async () => {
    const l = await local();
    await l.quotes.create(input);
    const http = scripted((path) =>
      path === '/health' ? ok({ ok: true }) : { ok: false, error: { kind: 'server', status: 500, message: '' } },
    );
    const engine = new SyncEngine(l.store, http, l.session, l.connectivity, () => () => undefined);
    for (let i = 1; i <= MAX_ATTEMPTS; i++) {
      await engine.run();
      const [op] = (await l.store.listOperations()).items;
      expect(op.attempts).toBe(i);
      if (i < MAX_ATTEMPTS) {
        expect(op.status).toBe('pending');
        expect(engine.getState().phase).toBe('server_error');
        // Make the backoff elapse for the next run.
        await l.store.updateOperationState(op.id, { status: 'pending', attempts: op.attempts, lastError: op.lastError, nextAttemptAt: null });
      } else {
        expect(op.status).toBe('failed');
      }
    }
    const pushes = http.calls.filter((c) => c === 'POST /sync/push').length;
    expect(pushes).toBe(MAX_ATTEMPTS);
    await engine.run();
    expect(http.calls.filter((c) => c === 'POST /sync/push').length).toBe(MAX_ATTEMPTS); // failed ops are not retried automatically
    engine.stop();
  });

  // Audit V-03: with ngrok in front, a stopped backend answers 502/504 and a stopped tunnel
  // answers an HTML page (often 404). Both mean "server not available", not "server rejected".
  it.each([
    ['ngrok endpoint offline (HTML 404)', { kind: 'http', status: 404, message: '' }],
    ['tunnel up, backend down (502)', { kind: 'server', status: 502, message: '' }],
    ['gateway timeout (504)', { kind: 'server', status: 504, message: '' }],
    ['HTML page with status 200', { kind: 'invalid_response', message: '' }],
  ] as const)('reports %s on /health as server unavailable and keeps the operation', async (_label, error) => {
    const l = await local();
    await l.quotes.create(input);
    const http = scripted(() => ({ ok: false, error: { ...error } }));
    const engine = new SyncEngine(l.store, http, l.session, l.connectivity, () => () => undefined);
    await engine.run();
    expect(engine.getState().phase).toBe('server_unreachable');
    expect(engine.getState().serverReachable).toBe(false);
    const [op] = (await l.store.listOperations()).items;
    expect(op).toMatchObject({ status: 'pending', attempts: 0 });
    engine.stop();
  });

  it('does not spend retry attempts when the gateway fails in the middle of a push (502)', async () => {
    const l = await local();
    await l.quotes.create(input);
    const http = scripted((path) =>
      path === '/health' ? ok({ ok: true }) : { ok: false, error: { kind: 'server', status: 502, message: '' } },
    );
    const engine = new SyncEngine(l.store, http, l.session, l.connectivity, () => () => undefined);
    for (let i = 0; i < MAX_ATTEMPTS + 1; i++) await engine.run();
    const [op] = (await l.store.listOperations()).items;
    expect(op).toMatchObject({ status: 'pending', attempts: 0 });
    expect(engine.getState().phase).toBe('server_unreachable');
    engine.stop();
  });

  it('marks forbidden operations failed immediately instead of retrying', async () => {
    const l = await local();
    await l.quotes.create(input);
    const http = scripted((path) =>
      path === '/health' ? ok({ ok: true }) : path.startsWith('/sync/pull') ? ok({ changes: [], cursor: 0 }) : { ok: false, error: { kind: 'forbidden', status: 403, message: '' } },
    );
    const engine = new SyncEngine(l.store, http, l.session, l.connectivity, () => () => undefined);
    await engine.run();
    const [op] = (await l.store.listOperations()).items;
    expect(op.status).toBe('failed');
    engine.stop();
  });

  it('runs one sync at a time (no overlapping cycles)', async () => {
    const l = await local();
    let inFlight = 0;
    let maxInFlight = 0;
    const http = scripted(async (path) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return path === '/health' ? ok({ ok: true }) : ok({ changes: [], cursor: 0 });
    });
    const engine = new SyncEngine(l.store, http, l.session, l.connectivity, () => () => undefined);
    await Promise.all([engine.run(), engine.run(), engine.run()]);
    expect(maxInFlight).toBe(1);
    // Requests made during a run collapse into exactly one follow-up cycle.
    expect(http.calls.filter((c) => c === 'GET /health')).toHaveLength(2);
    engine.stop();
  });
});
