/**
 * Explicit screen state machine shared by every ViewModel.
 *   loading -> success | error | offline
 * `offline` still carries locally available data so the UI never blanks out.
 */
export type ScreenState<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'success'; readonly data: T }
  | { readonly status: 'offline'; readonly data: T }
  | { readonly status: 'error'; readonly message: string; readonly retryable: boolean };

export const loading = <T>(): ScreenState<T> => ({ status: 'loading' });
export const success = <T>(data: T): ScreenState<T> => ({ status: 'success', data });
export const offline = <T>(data: T): ScreenState<T> => ({ status: 'offline', data });
export const failure = <T>(message: string, retryable = true): ScreenState<T> => ({
  status: 'error',
  message,
  retryable,
});
