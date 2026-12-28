import { gzipSync } from 'node:zlib';

import { gunzipCapped } from './gunzip-capped.js';

describe('gunzipCapped', () => {
  it('inflates a gzip buffer that fits the cap, including one exactly at it', async () => {
    const packed = gzipSync('hello world');
    expect((await gunzipCapped(packed, 1024)).toString()).toBe('hello world');
    expect((await gunzipCapped(packed, 11)).toString()).toBe('hello world');
  });

  it('refuses a small file that inflates past the cap, without producing the output (a zip bomb)', async () => {
    const bomb = gzipSync(Buffer.alloc(8 * 1024 * 1024, 0));
    expect(bomb.length).toBeLessThan(16 * 1024);
    await expect(gunzipCapped(bomb, 1024 * 1024)).rejects.toThrow('too-large');
  });

  it('refuses something that is not gzip, and a truncated gzip stream', async () => {
    await expect(gunzipCapped(Buffer.from('plain text'), 1024)).rejects.toThrow('not-gzip');
    await expect(gunzipCapped(gzipSync('hello world').subarray(0, 12), 1024)).rejects.toThrow('not-gzip');
    await expect(gunzipCapped(Buffer.alloc(0), 1024)).rejects.toThrow('not-gzip');
  });
});
