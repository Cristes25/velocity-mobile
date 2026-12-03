import { resolveSyncServerConfig } from '../config';

describe('resolveSyncServerConfig', () => {
  it('allows the local HTTP demo server only in development', () => {
    expect(resolveSyncServerConfig(undefined, true)).toEqual({ enabled: true, baseUrl: 'http://10.0.2.2:4000' });
    expect(resolveSyncServerConfig('http://10.0.2.2:4000', false).enabled).toBe(false);
  });

  it('requires an explicit HTTPS URL in production', () => {
    expect(resolveSyncServerConfig(undefined, false).enabled).toBe(false);
    expect(resolveSyncServerConfig('https://sync.example.org/', false)).toEqual({
      enabled: true,
      baseUrl: 'https://sync.example.org',
    });
  });

  it('rejects malformed URLs and embedded credentials', () => {
    expect(resolveSyncServerConfig('not a url', true).enabled).toBe(false);
    expect(resolveSyncServerConfig('https://user:pass@sync.example.org', false).enabled).toBe(false);
  });
});
