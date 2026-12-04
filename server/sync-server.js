'use strict';
/**
 * Velocity — DEMONSTRATION synchronization server (COP3655). Development
 * infrastructure, NOT production: it runs on the developer's computer and is
 * reached from devices through an HTTPS tunnel (ngrok) or the LAN.
 *
 * Security model (see docs/SECURITY.md):
 * - Real authentication: users in server/data/users.json with scrypt hashes
 *   (created with `npm run users -- add`). No default or hardcoded accounts.
 * - Sessions: random bearer tokens that expire (8 h by default); only their
 *   SHA-256 digest is stored. Logout revokes the token.
 * - Authorization: every record belongs to an organization; users only read
 *   and write records of their own organization.
 * - Validation: body size limit, strict ids, payload shape checks; rate
 *   limiting on login and on the whole API; generic error messages.
 * - Demo controls (/demo/outage, /demo/touch) are served by a SEPARATE
 *   listener bound to 127.0.0.1 that the tunnel never forwards.
 *
 * Sync protocol: optimistic concurrency (baseVersion must equal the server
 * version, else 409), idempotency by operation id, pull by global cursor
 * filtered by organization. State persisted atomically (tmp + rename).
 * Only Node.js built-ins are used.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const {
  MAX_PASSWORD,
  createRateLimiter,
  newToken,
  tokenDigest,
  validateUsername,
  verifyPassword,
  hashPassword,
} = require('./lib/auth');
const { seedDemoData } = require('./lib/seed');
const { createUserDirectory } = require('./lib/users');

const MAX_BODY = 64 * 1024;
const ID = /^[A-Za-z0-9-]{1,64}$/;
const ENTITIES = new Set(['quote', 'shipment']);
const DEFAULT_ORG = 'demo';
const DEFAULT_SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function emptyState() {
  return { seq: 0, entities: {}, changes: [], appliedOps: {}, sessions: {} };
}

/**
 * Loads state.json and upgrades older formats in memory without deleting
 * records: entities without an organization are assigned to DEFAULT_ORG, and
 * legacy plaintext demo tokens (format v1) are dropped because they were never
 * bound to a user.
 */
function normalizeState(raw) {
  const state = { ...emptyState(), ...raw };
  delete state.tokens;
  for (const entity of Object.values(state.entities)) if (!entity.orgId) entity.orgId = DEFAULT_ORG;
  state.sessions = state.sessions || {};
  return state;
}

function createStore(file) {
  let state = emptyState();
  if (file && fs.existsSync(file)) state = normalizeState(JSON.parse(fs.readFileSync(file, 'utf8')));
  return {
    state,
    save() {
      if (!file) return;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
      fs.renameSync(tmp, file);
    },
  };
}

function record(store, entity, id, data, orgId, userId = null) {
  const key = `${entity}:${id}`;
  const current = store.state.entities[key];
  const version = (current ? current.version : 0) + 1;
  store.state.seq += 1;
  store.state.entities[key] = {
    entity,
    id,
    version,
    orgId,
    updatedBy: userId,
    data: { ...data, version, syncedVersion: version },
  };
  store.state.changes.push({ seq: store.state.seq, entity, id });
  return version;
}

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

function send(res, status, body, extra = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...extra });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function httpError(status, code) {
  return Object.assign(new Error(code), { status, code });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const type = String(req.headers['content-type'] || '');
    if (!type.toLowerCase().startsWith('application/json')) return reject(httpError(415, 'unsupported_media_type'));
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > MAX_BODY) return reject(httpError(413, 'payload_too_large'));
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (c) => {
      if (tooLarge) return; // drained, not buffered; the 413 closes the connection
      size += c.length;
      if (size > MAX_BODY) {
        tooLarge = true;
        chunks.length = 0;
        reject(httpError(413, 'payload_too_large'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        const value = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
        if (!value || typeof value !== 'object' || Array.isArray(value)) return reject(httpError(400, 'invalid_body'));
        resolve(value);
      } catch {
        reject(httpError(400, 'invalid_json'));
      }
    });
    req.on('error', () => reject(httpError(400, 'invalid_body')));
  });
}

const isShortString = (v, max) => typeof v === 'string' && v.length <= max;

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const optionalObject = (v) => v === undefined || v === null || isPlainObject(v);
const boundedArray = (v, max) => v === undefined || (Array.isArray(v) && v.length <= max);
const SERVICE_LINES = new Set(['air', 'sea', 'land', 'local', 'customs']);

/**
 * Minimal structural validation: the server stays payload-agnostic otherwise
 * (business rules live in the client domain layer, see src/domain/quote-validation.ts).
 * Phase 2 fields (`service`, `exchangeRate`, per-line unit pricing) and the Phase 4
 * shipment `logistics` snapshot are optional,
 * so payloads from older clients keep being accepted.
 */
function validPayload(entity, entityId, payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload.id !== entityId) return false;
  if (!isShortString(payload.reference ?? '', 64) || !isShortString(payload.customerName ?? '', 200)) return false;
  if (payload.mode !== undefined && !SERVICE_LINES.has(payload.mode)) return false;
  if (entity === 'quote') {
    if (payload.costItems !== undefined && (!Array.isArray(payload.costItems) || payload.costItems.length > 100)) return false;
    if (Array.isArray(payload.costItems) && !payload.costItems.every(isPlainObject)) return false;
    if (!optionalObject(payload.service) || !optionalObject(payload.exchangeRate)) return false;
    if (isPlainObject(payload.service)) {
      const { freight, customs } = payload.service;
      if (!optionalObject(freight) || !optionalObject(customs)) return false;
      if (isPlainObject(freight) && (!boundedArray(freight.containers, 50) || !boundedArray(freight.dimensions, 50))) return false;
    }
  }
  if (entity === 'shipment' && payload.events !== undefined && (!Array.isArray(payload.events) || payload.events.length > 500)) return false;
  if (entity === 'shipment') {
    // Phase 4: optional logistics snapshot copied from the quotation.
    if (!optionalObject(payload.logistics)) return false;
    if (isPlainObject(payload.logistics)) {
      const l = payload.logistics;
      if (!isShortString(l.quoteReference ?? '', 64) || !optionalObject(l.service) || !boundedArray(l.specs, 40)) return false;
      if (Array.isArray(l.specs) && !l.specs.every(isPlainObject)) return false;
      if (isPlainObject(l.service) && isPlainObject(l.service.freight) && (!boundedArray(l.service.freight.containers, 50) || !boundedArray(l.service.freight.dimensions, 50))) return false;
    }
  }
  return true;
}

/**
 * @param {object} options
 * @param {string|null} [options.file] state.json path (null = memory only)
 * @param {string|null} [options.usersFile] users.json path
 * @param {object[]} [options.users] in-memory users (tests)
 * @param {boolean} [options.seed] add synthetic demo records to an empty store
 * @param {number} [options.sessionTtlMs]
 * @param {boolean} [options.trustProxy] use X-Forwarded-For (only behind a trusted tunnel/proxy)
 * @param {() => number} [options.now]
 */
function createServer({
  file = null,
  usersFile = null,
  users = null,
  seed = true,
  sessionTtlMs = DEFAULT_SESSION_TTL_MS,
  trustProxy = false,
  now = Date.now,
  log = () => {},
  loginLimit = 10,
  apiLimit = 300,
  scryptParams = undefined,
} = {}) {
  const store = createStore(file);
  const directory = createUserDirectory({ file: usersFile, users });
  if (seed && Object.keys(store.state.entities).length === 0) {
    seedDemoData((entity, id, data) => record(store, entity, id, data, DEFAULT_ORG));
    store.save();
  }
  const offline = { enabled: false };
  const loginByIp = createRateLimiter({ limit: loginLimit, windowMs: 15 * 60_000, now });
  const loginByUser = createRateLimiter({ limit: 5, windowMs: 15 * 60_000, now });
  const apiByIp = createRateLimiter({ limit: apiLimit, windowMs: 60_000, now });
  // Constant-cost check for unknown users (prevents user enumeration by timing).
  let dummyHash = null;
  const getDummyHash = () => (dummyHash ??= hashPassword('velocity-dummy-password', scryptParams));

  /**
   * Rate-limit key. Behind ONE trusted proxy (the ngrok agent), only the LAST
   * X-Forwarded-For entry is trustworthy: the proxy appends the address it saw,
   * while anything to its left is supplied by the client and could be rotated to
   * bypass the limits (audit V-01).
   */
  function clientIp(req) {
    if (trustProxy) {
      const entries = String(req.headers['x-forwarded-for'] || '').split(',').map((e) => e.trim()).filter(Boolean);
      const last = entries[entries.length - 1];
      if (last && last.length <= 64) return last;
    }
    return req.socket.remoteAddress || 'unknown';
  }

  function pruneSessions() {
    const t = now();
    for (const [digest, s] of Object.entries(store.state.sessions)) {
      if (Date.parse(s.expiresAt) <= t) delete store.state.sessions[digest];
    }
  }

  /** Returns { user, digest, session } or throws 401. */
  function authenticate(req) {
    const header = String(req.headers.authorization || '');
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw httpError(401, 'unauthorized');
    const digest = tokenDigest(token);
    const session = store.state.sessions[digest];
    if (!session) throw httpError(401, 'unauthorized');
    if (Date.parse(session.expiresAt) <= now()) {
      delete store.state.sessions[digest];
      store.save();
      throw httpError(401, 'session_expired');
    }
    const user = directory.findById(session.userId);
    if (!user) throw httpError(401, 'unauthorized');
    return { user, digest, session };
  }

  const publicUser = (u) => ({ id: u.id, username: u.username, displayName: u.displayName, orgId: u.orgId });

  async function login(req, res) {
    const ipWait = loginByIp.consume(clientIp(req));
    if (ipWait) return send(res, 429, { error: 'rate_limited' }, { 'Retry-After': String(ipWait) });
    const body = await readJson(req);
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!validateUsername(username) || password.length === 0 || password.length > MAX_PASSWORD) {
      return send(res, 400, { error: 'invalid_request' });
    }
    const userWait = loginByUser.blocked(username);
    if (userWait) return send(res, 429, { error: 'rate_limited' }, { 'Retry-After': String(userWait) });

    const user = directory.findByUsername(username);
    let ok = false;
    if (user) ok = await verifyPassword(password, user.password);
    else await verifyPassword(password, await getDummyHash());
    if (!ok) {
      loginByUser.consume(username);
      log('auth: login rejected');
      return send(res, 401, { error: 'invalid_credentials' });
    }
    loginByUser.reset(username);
    pruneSessions();
    const token = newToken();
    const expiresAt = new Date(now() + sessionTtlMs).toISOString();
    store.state.sessions[tokenDigest(token)] = { userId: user.id, createdAt: new Date(now()).toISOString(), expiresAt };
    store.save();
    log('auth: session issued');
    return send(res, 200, { token, expiresAt, user: publicUser(user) });
  }

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return send(res, 400, { error: 'invalid_request' });
    }
    // Never log headers, bodies, tokens or query strings.
    log(`${req.method} ${url.pathname}`);
    try {
      const wait = apiByIp.consume(clientIp(req));
      if (wait) return send(res, 429, { error: 'rate_limited' }, { 'Retry-After': String(wait) });

      if (req.method === 'GET' && url.pathname === '/health') {
        if (offline.enabled) return send(res, 503, { ok: false });
        return send(res, 200, { ok: true, service: 'velocity-sync', api: 2 });
      }
      if (offline.enabled) return send(res, 503, { error: 'unavailable' });

      if (req.method === 'POST' && url.pathname === '/auth/login') return await login(req, res);

      const { user, digest, session } = authenticate(req);

      if (req.method === 'GET' && url.pathname === '/auth/session') {
        return send(res, 200, { user: publicUser(user), expiresAt: session.expiresAt });
      }
      if (req.method === 'POST' && url.pathname === '/auth/logout') {
        delete store.state.sessions[digest];
        store.save();
        return send(res, 204);
      }

      if (req.method === 'POST' && url.pathname === '/sync/push') {
        const body = await readJson(req);
        const { opId, entity, entityId, baseVersion, payload } = body;
        const idempotencyKey = req.headers['idempotency-key'];
        if (
          typeof opId !== 'string' || !ID.test(opId) || idempotencyKey !== opId ||
          !ENTITIES.has(entity) || typeof entityId !== 'string' || !ID.test(entityId) ||
          !Number.isInteger(baseVersion) || baseVersion < 0 || !validPayload(entity, entityId, payload)
        ) {
          return send(res, 400, { error: 'invalid_operation' });
        }
        const applied = store.state.appliedOps[opId];
        if (applied) {
          if (applied.orgId && applied.orgId !== user.orgId) return send(res, 403, { error: 'forbidden' });
          return send(res, 200, { status: 'duplicate', version: applied.version });
        }
        const key = `${entity}:${entityId}`;
        const current = store.state.entities[key];
        if (current && current.orgId !== user.orgId) return send(res, 403, { error: 'forbidden' });
        const serverVersion = current ? current.version : 0;
        if (serverVersion !== baseVersion) return send(res, 409, { status: 'conflict', serverVersion });
        const version = record(store, entity, entityId, payload, user.orgId, user.id);
        store.state.appliedOps[opId] = { version, orgId: user.orgId, at: new Date(now()).toISOString() };
        store.save();
        return send(res, 200, { status: 'applied', version });
      }

      if (req.method === 'GET' && url.pathname === '/sync/pull') {
        const raw = url.searchParams.get('since') || '0';
        if (!/^\d{1,15}$/.test(raw)) return send(res, 400, { error: 'invalid_cursor' });
        const since = Number(raw);
        const latest = new Map();
        for (const c of store.state.changes) if (c.seq > since) latest.set(`${c.entity}:${c.id}`, c.seq);
        const changes = [];
        for (const [key, seq] of latest) {
          const e = store.state.entities[key];
          if (e && e.orgId === user.orgId) changes.push({ seq, entity: e.entity, id: e.id, version: e.version, data: e.data });
        }
        return send(res, 200, { changes, cursor: store.state.seq });
      }

      const match = /^\/entities\/(quote|shipment)\/([A-Za-z0-9-]{1,64})$/.exec(url.pathname);
      if (req.method === 'GET' && match) {
        const found = store.state.entities[`${match[1]}:${match[2]}`];
        // Records of another organization are indistinguishable from missing ones.
        if (!found || found.orgId !== user.orgId) return send(res, 404, { error: 'not_found' });
        return send(res, 200, { entity: found.entity, id: found.id, version: found.version, data: found.data });
      }

      return send(res, 404, { error: 'not_found' });
    } catch (error) {
      if (error && error.status) {
        return send(res, error.status, { error: error.code || 'error' }, error.status === 413 ? { Connection: 'close' } : {});
      }
      log('internal error');
      return send(res, 500, { error: 'internal_error' });
    }
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;

  /**
   * Demonstration controls. Served by a separate listener that must be bound to
   * 127.0.0.1 and is never tunnelled: a tunnel agent connects from loopback, so a
   * loopback check on the public listener would NOT protect these endpoints.
   */
  const control = {
    setOutage(enabled) {
      offline.enabled = enabled === true;
      return offline.enabled;
    },
    /** Simulates another user editing a record (to demonstrate conflicts). */
    touch(entity, id) {
      const found = store.state.entities[`${entity}:${id}`];
      if (!found) return null;
      const version = record(store, entity, id, { ...found.data, updatedAt: new Date(now()).toISOString() }, found.orgId, null);
      store.save();
      return version;
    },
  };
  const controlServer = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'POST' && url.pathname === '/demo/outage') {
        const body = await readJson(req);
        return send(res, 200, { outage: control.setOutage(body.enabled) });
      }
      const touch = /^\/demo\/touch\/(quote|shipment)\/([A-Za-z0-9-]{1,64})$/.exec(url.pathname);
      if (req.method === 'POST' && touch) {
        const version = control.touch(touch[1], touch[2]);
        return version === null ? send(res, 404, { error: 'not_found' }) : send(res, 200, { version });
      }
      return send(res, 404, { error: 'not_found' });
    } catch (error) {
      return send(res, (error && error.status) || 500, { error: (error && error.code) || 'internal_error' });
    }
  });

  return { server, controlServer, control, store, offline, directory };
}

module.exports = { createServer, normalizeState, DEFAULT_ORG };

if (require.main === module) {
  const port = Number(process.env.PORT || 4000);
  const controlPort = Number(process.env.CONTROL_PORT || 4001);
  // Default bind: loopback only (reachable through the tunnel). LAN access is an explicit opt-in.
  const host = process.env.HOST || '127.0.0.1';
  const dataDir = path.join(__dirname, 'data');
  const { server, controlServer, directory } = createServer({
    file: path.join(dataDir, 'state.json'),
    usersFile: path.join(dataDir, 'users.json'),
    trustProxy: process.env.TRUST_PROXY === '1',
    log: (line) => console.log(new Date().toISOString(), line),
  });
  if (directory.list().length === 0) {
    console.warn('AVISO: no hay usuarios. Cree uno con:  npm run users -- add <usuario> <organización>');
  }
  server.listen(port, host, () => {
    console.log(`Velocity — servidor de DEMOSTRACIÓN en http://${host}:${port} (no es infraestructura de producción)`);
    if (host !== '127.0.0.1') console.log('Escuchando también en la red local (HOST explícito).');
  });
  controlServer.listen(controlPort, '127.0.0.1', () => {
    console.log(`Controles de demostración solo en este equipo: http://127.0.0.1:${controlPort}/demo/outage`);
  });
}
