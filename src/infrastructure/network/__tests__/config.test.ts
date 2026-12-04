import { isPrivateHost, resolveSyncServerConfig } from '../config';

describe('resolveSyncServerConfig', () => {
  it('requires an explicit URL and never guesses one from Metro', () => {
    const cfg = resolveSyncServerConfig(undefined, true);
    expect(cfg.enabled).toBe(false);
    if (!cfg.enabled) expect(cfg.reason).toContain('EXPO_PUBLIC_SYNC_URL');
    expect(resolveSyncServerConfig('   ', true).enabled).toBe(false);
  });

  it('accepts the LAN demo server over HTTP only in development', () => {
    expect(resolveSyncServerConfig('http://192.168.1.20:4000/', true)).toEqual({
      enabled: true,
      baseUrl: 'http://192.168.1.20:4000',
      isLocalDemo: true,
    });
    expect(resolveSyncServerConfig('http://192.168.1.20:4000', false).enabled).toBe(false);
  });

  it('rejects cleartext HTTP towards public hosts (e.g. a tunnel)', () => {
    expect(resolveSyncServerConfig('http://abc-anonymous-8081.exp.direct:4000', true).enabled).toBe(false);
    expect(resolveSyncServerConfig('http://8.8.8.8:4000', true).enabled).toBe(false);
  });

  it('requires HTTPS in production', () => {
    expect(resolveSyncServerConfig('https://sync.example.org/', false)).toEqual({
      enabled: true,
      baseUrl: 'https://sync.example.org',
      isLocalDemo: false,
    });
  });

  it('rejects malformed URLs, other schemes and embedded credentials', () => {
    expect(resolveSyncServerConfig('not a url', true).enabled).toBe(false);
    expect(resolveSyncServerConfig('ftp://192.168.1.2', true).enabled).toBe(false);
    expect(resolveSyncServerConfig('https://user:pass@sync.example.org', false).enabled).toBe(false);
  });

  it('classifies private hosts', () => {
    for (const h of ['localhost', '127.0.0.1', '10.0.2.2', '192.168.0.5', '172.16.4.1', 'mi-pc.local']) {
      expect(isPrivateHost(h)).toBe(true);
    }
    for (const h of ['172.32.0.1', 'example.org', 'x.exp.direct']) expect(isPrivateHost(h)).toBe(false);
  });
});
