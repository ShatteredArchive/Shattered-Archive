// Runs the real service as its own process and calls it over HTTP, with its home directory pointed at
// a temporary folder so PSD_ROOT holds only the files generated here.
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { writePsdBuffer } from 'ag-psd';
import { PNG } from 'pngjs';

const packageDir = path.resolve(__dirname, '..');

// Red, green / blue, white, all opaque.
const PIXELS = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255];

/**
 * A PSD header that declares 30000 x 30000 RGB pixels (about 3.6 GB decoded) with no pixel data
 * behind it: the sizes are what a decoder allocates from.
 */
function oversizedPsd(): Buffer {
  const file = Buffer.alloc(40);
  file.write('8BPS', 0, 'ascii');
  file.writeUInt16BE(1, 4); // version; bytes 6-11 are reserved
  file.writeUInt16BE(3, 12); // channels
  file.writeUInt32BE(30000, 14); // height
  file.writeUInt32BE(30000, 18); // width
  file.writeUInt16BE(8, 22); // bits per channel
  file.writeUInt16BE(3, 24); // RGB
  // bytes 26-37: empty color mode data, image resources and layer sections
  // bytes 38-39: image data compression 0 (raw), followed by nothing
  return file;
}

async function freePort(): Promise<number> {
  const probe = net.createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

describe('GET /api/psd/png', () => {
  let home: string;
  let server: ChildProcess;
  let base: string;

  const png = (file: string) => fetch(`${base}/api/psd/png?path=${encodeURIComponent(file)}`);

  beforeAll(async () => {
    home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'psd-viewer-test-')));
    const root = path.join(home, 'Downloads');
    fs.mkdirSync(root);
    const imageData = { width: 2, height: 2, data: new Uint8ClampedArray(PIXELS) };
    fs.writeFileSync(path.join(root, 'flat.psd'), writePsdBuffer({ width: 2, height: 2, imageData }));
    fs.writeFileSync(path.join(root, 'corrupt.psd'), 'not a photoshop file');
    fs.writeFileSync(path.join(root, 'oversized.psd'), oversizedPsd());

    const port = await freePort();
    base = `http://127.0.0.1:${port}`;
    const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port), HOME: home, USERPROFILE: home };
    delete env.NODE_OPTIONS;
    server = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], { cwd: packageDir, env });
    await new Promise<void>((resolve, reject) => {
      let errors = '';
      server.stderr?.on('data', (chunk) => {
        errors += String(chunk);
      });
      server.stdout?.on('data', (chunk) => {
        if (String(chunk).includes('listening')) resolve();
      });
      server.once('exit', (code) => reject(new Error(`the server exited with ${code}: ${errors}`)));
    });
  }, 60_000);

  afterAll(async () => {
    if (server && server.exitCode === null) {
      const gone = new Promise((resolve) => server.once('exit', resolve));
      server.kill();
      await gone;
    }
    fs.rmSync(home, { recursive: true, force: true });
  });

  it('returns the composite as a PNG with the same size and pixels', async () => {
    const response = await png('flat.psd');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('x-psd-width')).toBe('2');
    expect(response.headers.get('x-psd-height')).toBe('2');
    const decoded = PNG.sync.read(Buffer.from(await response.arrayBuffer()));
    expect([decoded.width, decoded.height]).toEqual([2, 2]);
    expect([...decoded.data]).toEqual(PIXELS);
  });

  it('refuses a file that declares more pixels than the decoder allows, and keeps serving', async () => {
    const response = await png('oversized.psd');

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: expect.stringMatching(/^Failed to decode PSD: .*memory/i) });
    const health = await fetch(`${base}/health`);
    expect(health.status).toBe(200);
  });

  it('answers 500 for a file that is not a PSD', async () => {
    const response = await png('corrupt.psd');

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: expect.stringMatching(/^Failed to decode PSD: /) });
  });
});
