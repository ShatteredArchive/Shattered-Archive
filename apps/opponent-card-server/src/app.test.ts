import { loadPlayer } from './assess/load.js';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startServer, type Running } from './bootstrap.js';
import { loadConfig } from './config.js';
import { createApp, type RequestLogEntry } from './app.js';
import { ScanJob } from './scan-job.js';

// Every name here is invented.
const ORIGIN = 'https://client.example.test';
let root: string;
let running: Running;
let logged: RequestLogEntry[];
let env: Record<string, string>;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'opponent-api-'));
  await writeFile(path.join(root, 'a.txt'), "Kessa's slash hits Vorn!\nYour slash wounds Vorn!\nVorn is DEAD!!\n");
  env = {
    OPPONENT_CARD_ENABLED: 'true',
    OPPONENT_CARD_PORT: '0',
    OPPONENT_CARD_DATA_DIR: path.join(root, 'data'),
    OPPONENT_CARD_TEXT_LOG_DIR: root,
    OPPONENT_CARD_JSONL_LOG_DIR: path.join(root, 'none'),
    OPPONENT_CARD_ALLOWED_ORIGINS: ` ${ORIGIN} , `,
  };
  logged = [];
  running = await startServer(env, (entry) => logged.push(entry));
});
afterEach(async () => {
  await running.close();
  await rm(root, { recursive: true, force: true });
});

const call = (route: string, init?: RequestInit) => fetch(`http://127.0.0.1:${running.port}${route}`, init);
const post = (route: string, body: string, headers: Record<string, string> = {}) =>
  call(route, { method: 'POST', body, headers: { 'Content-Type': 'application/json', ...headers } });
const lookup = (name: string) => post('/cards/lookup', JSON.stringify({ name }));

async function scanned() {
  for (;;) {
    const status = await (await call('/scan')).json();
    if (status.state !== 'running') return status;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

it('answers health, and has no record before a scan', async () => {
  expect(await (await call('/health')).json()).toEqual({ ok: true });
  expect(await (await call('/scan')).json()).toMatchObject({ state: 'idle', finishedAt: null });
  const missing = await lookup('Vorn');
  expect([missing.status, await missing.json()]).toEqual([404, { error: 'no record' }]);
});

it('scans and then answers with the card', async () => {
  const started = await post('/scan', '{}');
  expect([started.status, (await started.json()).state]).toEqual([202, 'running']);
  expect(await scanned()).toMatchObject({ state: 'done', done: 1, total: 1, result: { cards: 1 } });
  expect(await (await lookup('Vorn')).json()).toMatchObject({ name: 'Vorn', low: 10, high: 32 });
});

it.each([['{}'], ['{"name":"V"}'], ['{"name":"Vorn x"}'], ['{"name":5}'], ['{"name":"Vorn","extra":1}'], ['["Vorn"]']])(
  'refuses the body %s',
  async (body) => {
    expect((await post('/cards/lookup', body)).status).toBe(400);
  },
);

it('refuses a body that is not JSON or is too large, without quoting it', async () => {
  const bad = await post('/cards/lookup', '{"name": Vorn}');
  expect([bad.status, await bad.json()]).toEqual([400, { error: 'invalid request' }]);
  const big = await post('/cards/lookup', JSON.stringify({ name: 'V'.repeat(2000) }));
  expect([big.status, await big.json()]).toEqual([413, { error: 'body too large' }]);
});

it('admits the configured origin and refuses another', async () => {
  const preflight = await call('/cards/lookup', { method: 'OPTIONS', headers: { Origin: ORIGIN } });
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get('access-control-allow-origin')).toBe(ORIGIN);
  expect((await call('/health', { headers: { Origin: ORIGIN } })).status).toBe(200);
  const other = await call('/health', { headers: { Origin: 'https://other.example.test' } });
  expect([other.status, other.headers.get('access-control-allow-origin')]).toEqual([403, null]);
});

it('offers names that start with what was typed, and refuses anything else', async () => {
  const names = (body: object) => post('/cards/names', JSON.stringify(body));
  const found = await names({ prefix: 'Zz' });
  expect([found.status, await found.json()]).toEqual([200, { names: [] }]);
  for (const body of [{ prefix: 'V' }, { prefix: '../x' }, { name: 'Vorn' }]) expect((await names(body)).status).toBe(400);
});

it('logs the route pattern and never a name (LOCAL-06)', async () => {
  await lookup('Vorn');
  await call('/cards/Vorn');
  expect(logged).toEqual([
    { method: 'POST', route: '/cards/lookup', status: 404 },
    { method: 'GET', route: 'unmatched', status: 404 },
  ]);
});

it('does not start on a port already taken', async () => {
  await expect(startServer({ ...env, OPPONENT_CARD_PORT: String(running.port) })).rejects.toThrow();
});

describe('configuration', () => {
  it.each([
    ['OPPONENT_CARD_ENABLED', 'yes'],
    ['OPPONENT_CARD_DATA_DIR', ''],
    ['OPPONENT_CARD_TEXT_LOG_DIR', ''],
    ['OPPONENT_CARD_JSONL_LOG_DIR', ''],
    ['OPPONENT_CARD_PORT', 'x'],
    ['OPPONENT_CARD_PORT', '70000'],
  ])('refuses %s=%s', (name, value) => {
    expect(() => loadConfig({ ...env, [name]: value })).toThrow(name);
  });

  it('defaults to loopback, port 65120 and no browser origin', () => {
    const { OPPONENT_CARD_PORT: _port, OPPONENT_CARD_ALLOWED_ORIGINS: _origins, ...rest } = env;
    expect(loadConfig(rest)).toMatchObject({ port: 65120, listenHost: '127.0.0.1', allowedOrigins: [] });
  });
});

describe('the scan job', () => {
  it('runs one scan at a time and reports a failure', async () => {
    let runs = 0;
    let fail: (error: Error) => void = () => {};
    const job = new ScanJob(
      () => new Promise((_resolve, reject) => ((runs += 1), (fail = reject))),
      () => new Date('2026-01-02T00:00:00.000Z'),
    );
    job.start();
    expect(job.start().state).toBe('running');
    expect(runs).toBe(1);
    fail(new Error('disk'));
    await new Promise((resolve) => setImmediate(resolve));
    expect(job.status()).toMatchObject({ state: 'failed', finishedAt: '2026-01-02T00:00:00.000Z', result: null });
    expect(job.start().state).toBe('running');
    expect(runs).toBe(2);
  });
});

describe('assessment', () => {
  it('is read from the player export when one is set, and is null without it', async () => {
    await post('/scan', '{}');
    await scanned();
    expect(await (await lookup('Vorn')).json()).toMatchObject({ name: 'Vorn', assessment: null });
    await mkdir(path.join(root, 'players', 'Vorn'), { recursive: true });
    await writeFile(path.join(root, 'players', 'Vorn', 'assessment.json'), '{"likely":1}');
    await running.close();
    running = await startServer({ ...env, OPPONENT_CARD_PLAYER_DIR: path.join(root, 'players') }, () => undefined);
    expect(await (await lookup('vorn')).json()).toMatchObject({ assessment: { likely: 1 } });
  });
});

describe('gear and damage', () => {
  it('is added to a card, and answers alone for a player with no fight data', async () => {
    const players = path.join(root, 'players');
    for (const name of ['Vorn', 'Unfought']) {
      await mkdir(path.join(players, name), { recursive: true });
      await writeFile(path.join(players, name, 'kit.json'), '{"skins":[]}');
    }
    await running.close();
    running = await startServer({ ...env, OPPONENT_CARD_PLAYER_DIR: players }, () => undefined);
    await post('/scan', '{}');
    await scanned();
    expect(await (await lookup('Vorn')).json()).toMatchObject({ low: 10, kit: { skins: [] } });
    expect(await (await lookup('unfought')).json()).toMatchObject({ name: 'Unfought', fights: 0, base: null, kit: { skins: [] } });
    expect((await lookup('Nobody')).status).toBe(404);
  });
});

it('says who a player is, also when nothing but the export knows them', async () => {
  const players = path.join(root, 'players');
  await mkdir(path.join(players, 'Kessa'), { recursive: true });
  await writeFile(path.join(players, 'Kessa', 'player.json'), JSON.stringify({ name: 'Kessa', level: 51, race: 'S-Elf', class: 'Wu Jen', org: 'NT' }));
  expect(await loadPlayer(players, 'Kessa')).toEqual({ name: 'Kessa', level: 51, race: 'Shalonesti Elf', class: 'Wu Jen', org: 'NT' });
  await writeFile(path.join(players, 'Kessa', 'player.json'), JSON.stringify({ name: 'Kessa', craft: 'Brewing', lastSeen: 5 }));
  expect(await loadPlayer(players, 'Kessa')).toMatchObject({ craft: 'Brewing', lastSeen: 5 });
  await writeFile(path.join(players, 'Kessa', 'player.json'), JSON.stringify({ name: 'Kessa', level: 51, race: 'S-Elf', class: 'Wu Jen', org: 'NT' }));
  expect(await loadPlayer(players, 'Nobody')).toBeNull();
  expect(await loadPlayer(undefined, 'Kessa')).toBeNull();

  const app = createApp({ allowedOrigins: [], lookup: () => null, scan: { start: jest.fn(), status: jest.fn() }, log: () => undefined, names: async () => [], player: (name) => loadPlayer(players, name) });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  const ask = (name: string) => fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/cards/lookup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
  expect(await (await ask('Kessa')).json()).toMatchObject({ name: 'Kessa', fights: 0, player: { race: 'Shalonesti Elf' } });
  expect((await ask('Nobody')).status).toBe(404);
  await new Promise((done) => server.close(done));
});
