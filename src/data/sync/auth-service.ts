import type { HttpClient } from '@/infrastructure/network/http-client';
import type { SessionAccount, SessionStore } from '@/infrastructure/security/session-store';

type Transport = Pick<HttpClient, 'request'>;

export type LoginFailure =
  | 'invalid_input'
  | 'invalid_credentials'
  | 'rate_limited'
  | 'offline'
  | 'unreachable'
  | 'timeout'
  | 'server_error'
  | 'not_configured'
  | 'workspace_mismatch';

export type LoginResult =
  | { readonly ok: true; readonly account: SessionAccount; readonly expiresAt: string }
  | { readonly ok: false; readonly reason: LoginFailure; readonly message: string };

interface LoginResponse {
  readonly token: string;
  readonly expiresAt: string;
  readonly user: { readonly id: string; readonly username: string; readonly displayName: string; readonly orgId: string };
}

const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/;

const FAILURE_MESSAGE: Record<LoginFailure, string> = {
  invalid_input: 'Escriba su usuario y contraseña.',
  invalid_credentials: 'Usuario o contraseña incorrectos.',
  rate_limited: 'Demasiados intentos. Espere unos minutos e intente de nuevo.',
  offline: 'Sin conexión a Internet. Puede seguir trabajando; inicie sesión cuando vuelva la conexión.',
  unreachable: 'No se pudo conectar con el servidor de sincronización.',
  timeout: 'El servidor no respondió a tiempo.',
  server_error: 'El servidor no pudo procesar la solicitud.',
  not_configured: 'Esta compilación no tiene servidor de sincronización configurado.',
  workspace_mismatch:
    'Este dispositivo tiene datos de otra cuenta. Inicie sesión con esa cuenta para no mezclar operaciones pendientes.',
};

const fail = (reason: LoginFailure): LoginResult => ({ ok: false, reason, message: FAILURE_MESSAGE[reason] });

function isLoginResponse(v: unknown): v is LoginResponse {
  if (!v || typeof v !== 'object') return false;
  const r = v as LoginResponse;
  return (
    typeof r.token === 'string' &&
    typeof r.expiresAt === 'string' &&
    !!r.user &&
    typeof r.user.id === 'string' &&
    typeof r.user.username === 'string' &&
    typeof r.user.displayName === 'string' &&
    typeof r.user.orgId === 'string'
  );
}

/**
 * Sign-in / sign-out against the sync server. Credentials are verified by the
 * server; the password is only held for the duration of the request and is
 * never stored or logged. The resulting session lives in SecureStore.
 */
export class AuthService {
  constructor(
    private readonly http: Transport | null,
    private readonly session: SessionStore,
  ) {}

  async login(usernameRaw: string, password: string): Promise<LoginResult> {
    if (!this.http) return fail('not_configured');
    const username = usernameRaw.trim().toLowerCase();
    if (!USERNAME.test(username) || password.length === 0 || password.length > 128) return fail('invalid_input');

    const res = await this.http.request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: { username, password },
      timeoutMs: 15_000,
    });
    if (!res.ok) {
      switch (res.error.kind) {
        case 'unauthorized':
          return fail('invalid_credentials');
        case 'rate_limited':
          return fail('rate_limited');
        case 'timeout':
          return fail('timeout');
        case 'offline':
          return fail('offline');
        case 'unreachable':
        case 'cancelled':
          return fail('unreachable');
        case 'http':
          return fail(res.error.status === 400 ? 'invalid_input' : 'server_error');
        default:
          return fail('server_error');
      }
    }
    if (!isLoginResponse(res.value)) return fail('server_error');

    const { token, expiresAt, user } = res.value;
    const account: SessionAccount = { userId: user.id, username: user.username, displayName: user.displayName, orgId: user.orgId };
    const owner = await this.session.getWorkspaceOwner();
    if (owner && owner.userId !== account.userId) {
      // Do not keep a session that could transmit another user's queued work.
      await this.http.request('/auth/logout', { method: 'POST', token, body: {}, timeoutMs: 5_000 });
      return fail('workspace_mismatch');
    }
    try {
      await this.session.saveSession({ ...account, token, expiresAt });
      if (!owner) await this.session.setWorkspaceOwner(account);
    } catch {
      return fail('server_error');
    }
    return { ok: true, account, expiresAt };
  }

  /** Revokes the server session when reachable; the local credential is always removed. */
  async logout(): Promise<void> {
    const token = await this.session.getToken();
    if (token && this.http) {
      await this.http.request('/auth/logout', { method: 'POST', token, body: {}, timeoutMs: 5_000 });
    }
    await this.session.clear();
  }

  getWorkspaceOwner(): Promise<SessionAccount | null> {
    return this.session.getWorkspaceOwner();
  }
}
