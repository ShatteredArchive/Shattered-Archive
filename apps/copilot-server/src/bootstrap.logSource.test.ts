import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { startServer } from './bootstrap';

/**
 * The production game and the Simulacrum are written to two folders, and Copilot follows exactly one of them. The bug this guards: both
 * sessions in one folder overwrote each other's room and connection, so Copilot answered for the wrong game and the training runs hung.
 */
let dir: string;
const servers: Server[] = [];

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'copilot-logsource-'));
});
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise<void>((resolve) => s.close(() => resolve()))));
  fs.rmSync(dir, { recursive: true, force: true });
});

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

const record = (type: string, payload: unknown): string => JSON.stringify({ type, subtype: '', level: 'debug', timestamp: new Date().toISOString(), payload });
const connect = (target: string): string => {
  const [host, port] = target.split(':');
  return `${record('game:remote-server:connect', { host, port: Number(port) })}\n`;
};
const room = (name: string): string => `${record('game:remote-server:gmcp', { type: 'gmcp', data: `room_data {"room": "${name}", "sector": "city", "exits": ["N"]}` })}\n`;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => Promise<boolean> | boolean): Promise<void> {
  for (let i = 0; i < 150 && !(await check()); i++) await sleep(20);
}

describe('the log source: one folder at a time', () => {
  async function boot(withSandbox: boolean) {
    const dslDir = path.join(dir, 'logs');
    const simDir = path.join(dir, 'logs-simulacrum');
    fs.mkdirSync(dslDir, { recursive: true });
    fs.mkdirSync(simDir, { recursive: true });
    const started = await startServer(
      {
        COPILOT_ENABLED: 'true',
        COPILOT_PORT: String(await freePort()),
        COPILOT_LISTEN_HOST: '127.0.0.1',
        COPILOT_DATA_DIR: dir,
        COPILOT_LOG_DIR: dslDir,
        ...(withSandbox ? { COPILOT_SANDBOX_LOG_DIR: simDir } : {}),
      },
      () => undefined,
      { pollMs: 20, scanMs: 20 },
    );
    servers.push(started.server);
    const base = `http://127.0.0.1:${started.config.port}`;
    const state = async (): Promise<{ room: { name: string } | null; connected: boolean; logSource: string }> => (await fetch(`${base}/state`)).json() as never;
    const post = (route: string, body: unknown): Promise<Response> => fetch(`${base}${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const scans = async (tailer: { stats: { scans: number } }, extra = 2): Promise<void> => {
      const before = tailer.stats.scans;
      await until(() => tailer.stats.scans >= before + extra);
    };
    return { started, base, state, post, scans, dslFile: path.join(dslDir, 'server.log-2026-12-11.jsonl'), simFile: path.join(simDir, 'server.log-2026-12-11.jsonl') };
  }

  it('reads the production folder by default and ignores everything written to the Simulacrum folder', async () => {
    const t = await boot(true);
    expect((await t.state()).logSource).toBe('dsl');
    t.started.learning.set(true);
    await t.scans(t.started.tailer);
    fs.writeFileSync(t.dslFile, connect('dsl-mud.org:4000') + room('DSL Square'));
    fs.writeFileSync(t.simFile, connect('simulacrum-server.shatteredarchive.dev:65001') + room('Sim Hall'));
    await until(async () => (await t.state()).room !== null);
    expect((await t.state()).room?.name).toBe('DSL Square');
    await sleep(150);
    expect((await t.state()).room?.name).toBe('DSL Square'); // the Simulacrum's room never arrives
    expect(t.started.sandboxTailer?.isPaused).toBe(true);
  });

  it('moves to the Simulacrum: the production session ends, the Simulacrum session is primed, and the production folder is no longer read', async () => {
    const t = await boot(true);
    t.started.learning.set(true);
    await t.scans(t.started.tailer);
    fs.writeFileSync(t.dslFile, connect('dsl-mud.org:4000') + room('DSL Square'));
    await until(async () => (await t.state()).room !== null);
    // the Simulacrum session is already open in its own folder (a connect and a room, as the pilot's sign-in would have written)
    fs.writeFileSync(t.simFile, connect('simulacrum-server.shatteredarchive.dev:65001') + room('Sim Hall'));

    const moved = await t.post('/log-source', { source: 'sandbox' });
    expect(moved.status).toBe(200);
    expect(await moved.json()).toEqual({ source: 'sandbox', sandboxAvailable: true });
    await until(async () => (await t.state()).room?.name === 'Sim Hall');
    expect(await t.state()).toMatchObject({ logSource: 'sandbox', connected: true, room: { name: 'Sim Hall' } });
    expect(t.started.tailer.isPaused).toBe(true);
    expect(t.started.sandboxTailer?.isPaused).toBe(false);

    // new Simulacrum records are followed; new production records are not
    await t.scans(t.started.sandboxTailer!);
    fs.appendFileSync(t.simFile, room('Sim Cellar'));
    fs.appendFileSync(t.dslFile, room('DSL Temple'));
    await until(async () => (await t.state()).room?.name === 'Sim Cellar');
    await sleep(150);
    expect((await t.state()).room?.name).toBe('Sim Cellar');
  });

  it('moves back to the production game: the Simulacrum session ends and the production one is primed', async () => {
    const t = await boot(true);
    t.started.learning.set(true);
    await t.scans(t.started.tailer);
    fs.writeFileSync(t.dslFile, connect('dsl-mud.org:4000') + room('DSL Square'));
    fs.writeFileSync(t.simFile, connect('simulacrum-server.shatteredarchive.dev:65001') + room('Sim Hall'));
    await t.post('/log-source', { source: 'sandbox' });
    await until(async () => (await t.state()).room?.name === 'Sim Hall');
    await t.post('/log-source', { source: 'dsl' });
    await until(async () => (await t.state()).room?.name === 'DSL Square');
    expect(await t.state()).toMatchObject({ logSource: 'dsl', room: { name: 'DSL Square' } });
    expect(t.started.sandboxTailer?.isPaused).toBe(true);
  });

  it('reads nothing while Copilot is off, whichever source is chosen, and starts the chosen folder when it is switched on', async () => {
    const t = await boot(true);
    fs.writeFileSync(t.simFile, connect('simulacrum-server.shatteredarchive.dev:65001') + room('Sim Hall'));
    await t.post('/log-source', { source: 'sandbox' });
    await sleep(150);
    expect(t.started.tailer.isPaused).toBe(true);
    expect(t.started.sandboxTailer?.isPaused).toBe(true);
    expect((await t.state()).room).toBeNull();
    t.started.learning.set(true);
    await until(async () => (await t.state()).room !== null);
    expect((await t.state()).room?.name).toBe('Sim Hall');
    expect(t.started.tailer.isPaused).toBe(true);
  });

  it('refuses the Simulacrum with 409 when its folder is not configured, and keeps following the production folder', async () => {
    const t = await boot(false);
    expect(t.started.sandboxTailer).toBeUndefined();
    const res = await t.post('/log-source', { source: 'sandbox' });
    expect(res.status).toBe(409);
    expect((await t.state()).logSource).toBe('dsl');
  });
});
