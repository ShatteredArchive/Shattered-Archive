import { memoryKvStore, type KvStore } from '../../autoleveling/autoleveling-idb';
import { createMapFindings, type FindingWants, type MapFindingsDeps } from './mapFindings';
import { MAP_FINDINGS_BUNDLE_MARKER } from './marker';

const DAY = new Date('2026-12-25T12:00:00Z');

interface Sent {
  path: string;
  body: Record<string, unknown>;
}

function setup(status: number | null | (() => number | null) = 200, wants: FindingWants = { exits: true, rooms: true }, store: KvStore = memoryKvStore()) {
  const sent: Sent[] = [];
  const deps: MapFindingsDeps = {
    store,
    wants: () => wants,
    post: async (path, body) => {
      sent.push({ path, body: body as Record<string, unknown> });
      return typeof status === 'function' ? status() : status;
    },
    now: () => DAY,
    session: 'p0123456789abcdef',
  };
  return { sent, store, wants, findings: createMapFindings(deps), deps };
}

describe('exit findings', () => {
  it('reports a refused exit with the room, the direction, the day and no player data', async () => {
    const { findings, sent } = setup();
    await findings.exit('missing', 'az11777', 'n', ' Low   Mountain Paths ');
    expect(sent).toEqual([
      {
        path: '/contribute/mapexit',
        body: { world: 'dsl', kind: 'missing', roomId: 'az11777', dir: 'N', title: 'Low Mountain Paths', day: '2026-12-25', source: 'player' },
      },
    ]);
    expect(Object.keys(sent[0].body).sort()).toEqual(['day', 'dir', 'kind', 'roomId', 'source', 'title', 'world']);
  });

  it('reports a shut door the map lacks as its own kind', async () => {
    const { findings, sent } = setup();
    await findings.exit('shut', 'az11777', 'ne', 'Gatehouse');
    expect(sent[0].body).toMatchObject({ kind: 'shut', dir: 'NE' });
  });

  it('sends each finding once, in this page and after a reload (E1)', async () => {
    const { findings, sent, store } = setup();
    await findings.exit('missing', 'az1', 'n', 'Hall');
    await findings.exit('missing', 'az1', 'n', 'Hall');
    expect(sent).toHaveLength(1);
    const reloaded = createMapFindings({ store, wants: () => ({ exits: true, rooms: true }), post: async (p, b) => (sent.push({ path: p, body: b as Record<string, unknown> }), 200), now: () => DAY });
    await reloaded.exit('missing', 'az1', 'n', 'Hall');
    expect(sent).toHaveLength(1);
    await reloaded.exit('missing', 'az1', 's', 'Hall'); // another direction is another finding
    await reloaded.exit('shut', 'az1', 'n', 'Hall'); // and another kind
    expect(sent).toHaveLength(3);
  });

  it('counts "already there" (409) as sent and keeps it, so it is never asked again (E2)', async () => {
    const { findings, sent, store } = setup(409);
    await findings.exit('missing', 'az1', 'n', 'Hall');
    expect(await store.get('sent|exit|missing|az1|N')).toMatchObject({ status: 409 });
    await findings.exit('missing', 'az1', 'n', 'Hall');
    expect(sent).toHaveLength(1);
  });

  it('keeps a refusal that sending again cannot change (400, 413) so it is not sent again', async () => {
    for (const status of [400, 413]) {
      const { findings, sent, store } = setup(status);
      await findings.exit('missing', 'az1', 'n', 'Hall');
      expect(await store.get('sent|exit|missing|az1|N')).toMatchObject({ status });
      await findings.exit('missing', 'az1', 'n', 'Hall');
      expect(sent).toHaveLength(1);
    }
  });

  it.each([429, 503, 500, null])('does not mark it sent when the site answers %s, and does not retry within this page (E3)', async (status) => {
    const { findings, sent, store } = setup(status);
    await findings.exit('missing', 'az1', 'n', 'Hall');
    expect(await store.get('sent|exit|missing|az1|N')).toBeNull();
    await findings.exit('missing', 'az1', 'n', 'Hall');
    expect(sent).toHaveLength(1);
    // a new page tries again
    const later = createMapFindings({ store, wants: () => ({ exits: true, rooms: true }), post: async (p, b) => (sent.push({ path: p, body: b as Record<string, unknown> }), 200), now: () => DAY });
    await later.exit('missing', 'az1', 'n', 'Hall');
    expect(sent).toHaveLength(2);
  });

  it('sends nothing while the setting is off, and starts when it is switched on (E5)', async () => {
    const wants = { exits: false, rooms: true };
    const { findings, sent } = setup(200, wants);
    await findings.exit('missing', 'az1', 'n', 'Hall');
    expect(sent).toEqual([]);
    wants.exits = true;
    await findings.exit('missing', 'az1', 'n', 'Hall');
    expect(sent).toHaveLength(1);
  });

  it.each([
    ['a room of another map layer', 'mr24413', 'n', 'Hall'],
    ['a room id that is not one', 'AZ 1', 'n', 'Hall'],
    ['a direction the game does not have', 'az1', 'sideways', 'Hall'],
    ['a room with no title yet', 'az1', 'n', '  '],
  ])('sends nothing for %s (E4)', async (_why, room, dir, title) => {
    const { findings, sent } = setup();
    await findings.exit('missing', room, dir, title);
    expect(sent).toEqual([]);
  });

  it('cuts a long title and strips control characters from it', async () => {
    const { findings, sent } = setup();
    await findings.exit('missing', 'az1', 'n', `\u001b[31m${'x'.repeat(300)}`);
    const title = sent[0].body.title as string;
    expect(title.length).toBe(120);
    expect(title).not.toMatch(/\u001b/);
  });

  it('is never disturbed by a store or a connection that fails', async () => {
    const broken: KvStore = { ...memoryKvStore(), get: async () => Promise.reject(new Error('idb gone')) };
    const { findings, sent } = setup(200, { exits: true, rooms: true }, broken);
    await expect(findings.exit('missing', 'az1', 'n', 'Hall')).resolves.toBeUndefined();
    expect(sent).toEqual([]);
    const throwing = createMapFindings({ store: memoryKvStore(), wants: () => ({ exits: true, rooms: true }), post: async () => Promise.reject(new Error('offline')) });
    await expect(throwing.exit('missing', 'az1', 'n', 'Hall')).resolves.toBeUndefined();
  });
});

describe('room findings', () => {
  const unknown = { anchor: { roomId: 'az11777', title: 'Low Mountain Paths' }, move: 'E' as const, title: 'Beneath the Tempest', exits: ['west', 'north'] };

  it('reports the room with the way back named after where it came from, and never a description', async () => {
    const { findings, sent } = setup();
    await findings.room(unknown);
    expect(sent).toHaveLength(1);
    expect(sent[0].path).toBe('/contribute/mapdiscovery');
    expect(sent[0].body).toEqual({
      world: 'dsl',
      anchor: { roomId: 'az11777', title: 'Low Mountain Paths' },
      rooms: [{ key: 'r1', title: 'Beneath the Tempest', seen: 1, exits: [{ dir: 'W', toTitle: 'Low Mountain Paths' }, { dir: 'N' }] }],
      session: 'p0123456789abcdef',
      day: '2026-12-25',
      source: 'player',
    });
  });

  it('sends one report per anchor, move and title, and a different move is a different finding', async () => {
    const { findings, sent } = setup();
    await findings.room(unknown);
    await findings.room(unknown);
    await findings.room({ ...unknown, move: 'S', exits: ['north'] });
    expect(sent).toHaveLength(2);
  });

  it('sends nothing while the setting is off (E5), and keeps the two settings apart', async () => {
    const { findings, sent } = setup(200, { exits: true, rooms: false });
    await findings.room(unknown);
    expect(sent).toEqual([]);
    const other = setup(200, { exits: false, rooms: true });
    await other.findings.room(unknown);
    await other.findings.exit('missing', 'az1', 'n', 'Hall');
    expect(other.sent.map((s) => s.path)).toEqual(['/contribute/mapdiscovery']);
  });

  it('drops duplicate and unknown exits, and sends nothing for an anchor of another layer or a blank title (E4)', async () => {
    const { findings, sent } = setup();
    await findings.room({ ...unknown, exits: ['west', 'w', 'west', 'sideways'] });
    expect((sent[0].body.rooms as { exits: unknown[] }[])[0].exits).toEqual([{ dir: 'W', toTitle: 'Low Mountain Paths' }]);
    const none = setup();
    await none.findings.room({ ...unknown, anchor: { roomId: 'mr24413', title: 'x' } });
    await none.findings.room({ ...unknown, title: ' ' });
    await none.findings.room({ ...unknown, anchor: { roomId: 'az1', title: ' ' } });
    expect(none.sent).toEqual([]);
  });

  it('sends the ten exits a room can have, and a title cut to what the site takes', async () => {
    const { findings, sent } = setup();
    await findings.room({ ...unknown, exits: ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'u', 'd'] });
    await findings.room({ ...unknown, title: 'x'.repeat(400) });
    expect(sent).toHaveLength(2);
    expect(((sent[1].body.rooms as { title: string }[])[0].title).length).toBe(120);
  });

  it('does not send a finding the site would refuse, and does not look at it again', async () => {
    const { deps, sent } = setup();
    const findings = createMapFindings({ ...deps, session: 'has space' });
    await findings.room(unknown);
    await findings.room(unknown);
    expect(sent).toEqual([]);
  });
});

describe('the bundle marker', () => {
  it('is the string the local-only check looks for in a production dist, and it is used by the code so it stays in a local bundle', async () => {
    expect(MAP_FINDINGS_BUNDLE_MARKER).toBe('sa-map-findings-local-v1');
    const { findings, store } = setup();
    await findings.exit('missing', 'az1', 'n', 'Hall');
    expect(await store.get('sent|exit|missing|az1|N')).toMatchObject({ build: MAP_FINDINGS_BUNDLE_MARKER });
  });
});
