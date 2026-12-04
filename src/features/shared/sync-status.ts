import type { SyncPhase } from '@/data/sync/sync-engine';

export type SyncIndicatorKind =
  | 'synced'
  | 'pending'
  | 'syncing'
  | 'offline'
  | 'server_down'
  | 'timeout'
  | 'auth_required'
  | 'server_error'
  | 'not_configured'
  | 'attention';

export interface SyncIndicatorState {
  readonly kind: SyncIndicatorKind;
  /** Short label for the compact indicator. */
  readonly label: string;
  /** Full sentence for screen readers / the sync center. */
  readonly description: string;
}

/** Pure mapping (tested): connectivity loss, server outage and active sync are always distinct. */
export function describeSync(phase: SyncPhase, pending: number, problems: number): SyncIndicatorState {
  const queued = pending > 0 ? ` · ${pending}` : '';
  if (problems > 0) {
    return { kind: 'attention', label: `${problems} por revisar`, description: `${problems} operaciones necesitan su revisión en Perfil.` };
  }
  switch (phase) {
    case 'offline':
      return { kind: 'offline', label: `Sin conexión${queued}`, description: `El dispositivo no tiene conexión. ${pending} cambios esperan en la cola local.` };
    case 'server_unreachable':
      return { kind: 'server_down', label: `Servidor caído${queued}`, description: `Hay conexión, pero el servidor de sincronización no responde. ${pending} cambios en cola.` };
    case 'timeout':
      return { kind: 'timeout', label: `Sin respuesta${queued}`, description: `El servidor no respondió a tiempo. ${pending} cambios en cola; se reintentará.` };
    case 'auth_required':
      return { kind: 'auth_required', label: `Inicie sesión${queued}`, description: `Se necesita iniciar sesión para sincronizar. ${pending} cambios se conservan en el dispositivo.` };
    case 'server_error':
      return { kind: 'server_error', label: `Error del servidor${queued}`, description: `El servidor respondió con un error. ${pending} cambios en cola; se reintentará.` };
    case 'syncing':
      return { kind: 'syncing', label: 'Sincronizando', description: 'Sincronización en curso.' };
    case 'disabled':
      return { kind: 'not_configured', label: 'Sin servidor', description: 'No hay servidor de sincronización configurado; los datos se guardan solo en el dispositivo.' };
    case 'error':
      return { kind: 'attention', label: 'Error de sync', description: 'La última sincronización falló; se reintentará.' };
    default:
      return pending > 0
        ? { kind: 'pending', label: `${pending} pendientes`, description: `${pending} cambios esperan sincronización.` }
        : { kind: 'synced', label: 'Al día', description: 'Todos los cambios están sincronizados.' };
  }
}
