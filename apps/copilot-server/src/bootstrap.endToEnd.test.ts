import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { validateMapFile } from '@shatteredarchive/shattered-maps-core';
import { startServer } from './bootstrap';
import { inputLine, loginLine, viewJsonl } from './testing/worldFixtures';

/**
 * Phase 31's one end-to-end pass of the server side, over real HTTP and real files in a scratch folder (never the owner's data):
 * a walk in the game log -> a suggestion -> a correction with a why -> a ticket -> a scrubbed bundle -> a finding -> the owner's
 * acceptance -> the training counts, and, from the same walk, the candidate map layer. The pieces are tested one by one elsewhere
 * (`bootstrap.test.ts`, `teacher/*.test.ts`); this proves they work together on one server.
 */
let dir: string;
const servers: Server[] = [];

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'copilot-e2e-'));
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

const until = async (check: () => Promise<boolean>): Promise<void> => {
  for (let i = 0; i < 300 && !(await check()); i++) await new Promise((resolve) => setTimeout(resolve, 20));
};

describe('the whole server side, in one pass', () => {
  it('walk -> suggestion -> correction with a why -> ticket -> bundle -> finding -> acceptance -> metrics, and the candidate map from the same walk', async () => {
    const matrixFile = path.join(dir, 'matrix.json');
    fs.writeFileSync(matrixFile, JSON.stringify([{ codename: 'Agate', male: 'Zorvak' }]));
    const day = path.join(dir, 'logs', '2026', '11', '05');
    fs.mkdirSync(day, { recursive: true });
    const logFile = path.join(day, 'server.log-2026-11-06.jsonl');
    const started = await startServer(
      {
        COPILOT_ENABLED: 'true',
        COPILOT_PORT: String(await freePort()),
        COPILOT_LISTEN_HOST: '127.0.0.1',
        COPILOT_DATA_DIR: dir,
        COPILOT_LOG_DIR: path.join(dir, 'logs'),
        COPILOT_MATRIX_PATH: matrixFile,
        COPILOT_MODEL_BACKEND: 'fake',
      },
      () => undefined,
      { pollMs: 20, scanMs: 20 },
    );
    servers.push(started.server);
    const base = `http://127.0.0.1:${started.config.port}`;
    const get = async (route: string): Promise<{ status: number; body: any }> => {
      const res = await fetch(`${base}${route}`);
      return { status: res.status, body: await res.json() };
    };
    const post = (route: string, body: unknown): Promise<Response> => fetch(`${base}${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

    // Copilot starts off and learns only what is written after it is switched on
    const before = started.tailer.stats.scans;
    started.learning.set(true);
    await until(async () => started.tailer.stats.scans >= before + 2);

    // 1. a walk in the game log: connect, log in, the hall, north to the study, back south
    const t = Date.now() - 10_000; // recent, or the feed counts as stale and nothing is suggested
    const connect = JSON.stringify({ type: 'game:remote-server:connect', subtype: '', level: 'debug', timestamp: new Date(t).toISOString(), payload: { host: 'dsl-mud.org', port: 4000 } });
    const hall = { title: 'Hall of Lanterns', gmcpExits: ['N'], exitWords: ['north'] };
    const study = { title: 'Quiet Study', gmcpExits: ['S'], exitWords: ['south'] };
    fs.writeFileSync(logFile, [connect, loginLine(t + 500, 'Velmora'), ...viewJsonl(t + 2000, hall), inputLine(t + 3000, 'north'), ...viewJsonl(t + 4000, study), inputLine(t + 5000, 'south'), ...viewJsonl(t + 6000, hall)].join('\n') + '\n');

    // 2. a suggestion the (fake) model made from it
    type Offered = { id: string; command: string; character: string };
    const offered = async (): Promise<Offered[]> => (await get('/suggestions')).body.suggestions as Offered[];
    await until(async () => (await offered()).some((s) => s.command === 'score'));
    const look = (await offered()).find((s) => s.command === 'score') as Offered;
    expect(look).toBeDefined();
    expect(look.character).toMatch(/^[A-Za-z]+-U$/); // a codename, never the login name

    // 3. the owner corrects it and says why: answered at once, a proposed lesson follows
    const correction = { id: 'd-e2e', suggestionId: look.id, character: look.character, at: Date.now(), outcome: 'corrected', command: 'search door', why: 'There is a hidden door in this hall' };
    expect((await post('/decisions', correction)).status).toBe(201);
    await until(async () => ((await get('/lessons?status=proposed')).body.lessons as unknown[]).length > 0);
    expect((await get('/lessons?status=proposed')).body.lessons).toMatchObject([{ status: 'proposed', sourceDecisionId: 'd-e2e' }]);
    expect((await get('/lessons?status=accepted')).body.lessons).toEqual([]); // nothing is applied before a teaching session accepts it

    // 4. a situation the agent could not handle becomes a ticket
    const ticket = { id: 't-e2e', createdAt: Date.now(), character: look.character, reason: 'unknown-situation', sphere: 'interaction', kind: 'interact', situationKey: 'hall-door', summary: "Velmora tells you 'knock'.", status: 'open' };
    expect((await post('/tickets', ticket)).status).toBe(201);
    // the server also files its own hint ticket for a room nobody taught it (Phase 42), so this one is among the open ones
    expect((await get('/tickets?status=open')).body.tickets).toEqual(expect.arrayContaining([expect.objectContaining({ id: 't-e2e', status: 'open' })]));

    // 5. a teaching session reads a scrubbed bundle: the login name is not in it
    const bundle = (await (await post('/bundles', {})).json()) as { id: string; folder: string };
    const bundleDir = path.join(dir, bundle.folder);
    const bundleText = fs.readFileSync(path.join(bundleDir, 'bundle.json'), 'utf8');
    expect(bundleText).toContain('t-e2e');
    expect(bundleText).not.toContain('Velmora');
    expect(fs.readFileSync(path.join(bundleDir, 'summary.md'), 'utf8')).not.toContain('Velmora');

    // 6. the finding resolves the ticket, and only the owner's acceptance counts it
    const finding = { id: 'f-e2e', ticketId: 't-e2e', createdAt: Date.now(), verdict: 'data-gap', why: 'The expert lacks this door.', artifacts: [{ path: 'tools/archive-mcp/experts/rooms.json', kind: 'expert' }], acceptedBy: null };
    expect((await post('/findings', finding)).status).toBe(201);
    expect((await get('/metrics/training')).body.totals).toMatchObject({ findingsAccepted: 0 });
    expect((await post('/tickets/t-e2e/accept', { acceptedBy: 'owner' })).status).toBe(200);
    expect((await get('/metrics/training')).body.totals).toMatchObject({ resolved: 1, findingsAccepted: 1, accepted: 1 });

    // 7. the same walk made the candidate map: a valid file with both rooms, no login name, one walked link each way
    await until(async () => (await get('/world/stats')).body.textOk >= 3);
    const candidates = (await get('/world/candidates')).body;
    expect(validateMapFile(candidates).ok).toBe(true);
    const rooms = candidates.continents[0].areas[0].subzones[0].rooms as { id: string; title: string }[];
    expect(rooms.map((r) => r.title).sort()).toEqual(['Hall of Lanterns', 'Quiet Study']);
    expect(JSON.stringify(candidates)).not.toContain('Velmora');
    const hallRoom = rooms.find((r) => r.title === 'Hall of Lanterns') as { id: string };
    expect((await get(`/world/rooms/${hallRoom.id}`)).body.exits).toEqual([expect.objectContaining({ dir: 'N', toTitle: 'Quiet Study' })]);
  }, 30_000);
});
