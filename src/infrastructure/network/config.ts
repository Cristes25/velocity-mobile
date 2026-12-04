/**
 * Sync server configuration — independent from Metro.
 *
 * The backend URL is ALWAYS explicit: `EXPO_PUBLIC_SYNC_URL` (e.g. in `.env.local`).
 * It is never derived from the Metro/Expo Go host: with `--tunnel` that host is a
 * public tunnel that does not route to the demo server, and even on LAN the
 * bundler and the backend are separate services.
 *
 * The URL is NOT a secret (no credentials ever live in the client or in
 * EXPO_PUBLIC_* variables). Cleartext HTTP is accepted only in development and
 * only towards a private network (the local demo server); release builds require HTTPS.
 */
export type SyncServerConfig =
  | { readonly enabled: true; readonly baseUrl: string; readonly isLocalDemo: boolean }
  | { readonly enabled: false; readonly reason: string };

export const SYNC_URL_HELP =
  'Defina EXPO_PUBLIC_SYNC_URL en .env.local (por ejemplo https://<su-dominio>.ngrok-free.app) y reinicie Expo con --clear.';

const PRIVATE_HOST =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[A-Za-z0-9-]+\.local)$/;

/** True when the host is on a private network (LAN / loopback / mDNS). */
export function isPrivateHost(hostname: string): boolean {
  return PRIVATE_HOST.test(hostname);
}

export function resolveSyncServerConfig(
  raw: string | undefined = process.env.EXPO_PUBLIC_SYNC_URL,
  isDev: boolean = __DEV__,
): SyncServerConfig {
  const candidate = raw?.trim() ?? '';
  if (!candidate) {
    return { enabled: false, reason: `Servidor de sincronización no configurado. ${SYNC_URL_HELP}` };
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { enabled: false, reason: 'La dirección del servidor de sincronización no es válida.' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { enabled: false, reason: 'La dirección del servidor debe usar HTTP o HTTPS.' };
  }
  if (url.username || url.password) {
    return { enabled: false, reason: 'La dirección del servidor no puede incluir credenciales.' };
  }
  if (url.protocol === 'http:') {
    if (!isDev) return { enabled: false, reason: 'Las compilaciones de producción solo sincronizan por HTTPS.' };
    if (!isPrivateHost(url.hostname)) {
      return {
        enabled: false,
        reason: 'HTTP sin cifrar solo se permite hacia la red local. Use HTTPS para servidores públicos.',
      };
    }
  }
  return {
    enabled: true,
    baseUrl: `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`,
    isLocalDemo: isPrivateHost(url.hostname),
  };
}
