/**
 * Sync server configuration. The URL is NOT a secret (no credentials ever live
 * in the client or in EXPO_PUBLIC_* variables). Cleartext HTTP is accepted only
 * in development builds, for the local demo server; release builds require HTTPS.
 */
const DEFAULT_DEV_URL = 'http://10.0.2.2:4000'; // Android emulator -> host machine

export type SyncServerConfig =
  | { readonly enabled: true; readonly baseUrl: string }
  | { readonly enabled: false; readonly reason: string };

export function resolveSyncServerConfig(
  raw: string | undefined = process.env.EXPO_PUBLIC_SYNC_URL,
  isDev: boolean = __DEV__,
): SyncServerConfig {
  const candidate = raw?.trim() || (isDev ? DEFAULT_DEV_URL : '');
  if (!candidate) return { enabled: false, reason: 'No hay servidor de sincronización configurado.' };

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { enabled: false, reason: 'La dirección del servidor de sincronización no es válida.' };
  }
  if (url.protocol !== 'https:' && !(isDev && url.protocol === 'http:')) {
    return { enabled: false, reason: 'Las compilaciones de producción solo sincronizan por HTTPS.' };
  }
  if (url.username || url.password) {
    return { enabled: false, reason: 'La dirección del servidor no puede incluir credenciales.' };
  }
  return { enabled: true, baseUrl: candidate.replace(/\/+$/, '') };
}
