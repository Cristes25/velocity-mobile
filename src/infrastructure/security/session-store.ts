import type { SecureKeyValue } from '../storage/secure-kv';

const SESSION_KEY = 'vel.session.v2';
const LEGACY_TOKEN_KEY = 'vel.session.token.v1';
const OWNER_KEY = 'vel.workspace.owner.v1';
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

export interface SessionAccount {
  readonly userId: string;
  readonly username: string;
  readonly displayName: string;
  readonly orgId: string;
}

export interface StoredSession extends SessionAccount {
  readonly token: string;
  /** ISO timestamp issued by the server. */
  readonly expiresAt: string;
}

function isAccount(v: unknown): v is SessionAccount {
  if (!v || typeof v !== 'object') return false;
  const a = v as Record<string, unknown>;
  return (
    typeof a.userId === 'string' &&
    ID_PATTERN.test(a.userId) &&
    typeof a.username === 'string' &&
    a.username.length <= 32 &&
    typeof a.displayName === 'string' &&
    a.displayName.length <= 120 &&
    typeof a.orgId === 'string' &&
    a.orgId.length <= 32
  );
}

function parse<T>(raw: string | null, guard: (v: unknown) => v is T): T | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return guard(value) ? value : null;
  } catch {
    return null;
  }
}

const isSession = (v: unknown): v is StoredSession =>
  isAccount(v) &&
  typeof (v as StoredSession).token === 'string' &&
  TOKEN_PATTERN.test((v as StoredSession).token) &&
  typeof (v as StoredSession).expiresAt === 'string' &&
  Number.isFinite(Date.parse((v as StoredSession).expiresAt));

/**
 * Session credentials for the sync server, stored only in SecureStore
 * (iOS Keychain / Android KeyStore, this-device-only). Never in SQLite,
 * AsyncStorage, files or logs. The password is never stored.
 *
 * Workspace owner: the first account that signs in on this device owns the
 * local workspace (encrypted database + outbox). Operations queued on this
 * device are only ever transmitted with that account's session, so they can
 * never be attributed to a different user. Signing out keeps the owner.
 */
export class SessionStore {
  constructor(private readonly kv: SecureKeyValue) {}

  async getSession(): Promise<StoredSession | null> {
    return parse(await this.kv.getItem(SESSION_KEY), isSession);
  }

  /** Token only while it has not expired locally (the server still has the final word). */
  async getToken(nowMs: number = Date.now()): Promise<string | null> {
    const session = await this.getSession();
    if (!session || Date.parse(session.expiresAt) <= nowMs) return null;
    return session.token;
  }

  async saveSession(session: StoredSession): Promise<void> {
    if (!isSession(session)) throw new Error('Sesión no válida.');
    await this.kv.setItem(SESSION_KEY, JSON.stringify(session));
  }

  /** Removes the remote credential; local data and the workspace owner are kept. */
  async clear(): Promise<void> {
    await this.kv.deleteItem(SESSION_KEY);
    await this.kv.deleteItem(LEGACY_TOKEN_KEY);
  }

  async getWorkspaceOwner(): Promise<SessionAccount | null> {
    return parse(await this.kv.getItem(OWNER_KEY), isAccount);
  }

  async setWorkspaceOwner(account: SessionAccount): Promise<void> {
    if (!isAccount(account)) throw new Error('Cuenta no válida.');
    const { userId, username, displayName, orgId } = account;
    await this.kv.setItem(OWNER_KEY, JSON.stringify({ userId, username, displayName, orgId }));
  }
}
