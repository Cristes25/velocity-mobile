/// <reference types="node" />
/* Test-only minimal fetch over node:http (jest-expo replaces the global fetch with a mock). */
import { request } from 'node:http';

export const nodeFetch: typeof fetch = (input, init) =>
  new Promise((resolve, reject) => {
    const url = new URL(String(input));
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const req = request(
      { hostname: url.hostname, port: url.port, path: url.pathname + url.search, method: init?.method ?? 'GET', headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode ?? 0;
          resolve({
            status,
            ok: status >= 200 && status < 300,
            headers: {
              get: (name: string) => {
                const v = res.headers[name.toLowerCase()];
                return v === undefined ? null : String(v);
              },
            },
            json: async () => JSON.parse(text),
            text: async () => text,
          } as unknown as Response);
        });
      },
    );
    const signal = init?.signal;
    if (signal) {
      if (signal.aborted) req.destroy(new Error('aborted'));
      signal.addEventListener('abort', () => req.destroy(new Error('aborted')));
    }
    req.on('error', reject);
    if (typeof init?.body === 'string') req.write(init.body);
    req.end();
  });
