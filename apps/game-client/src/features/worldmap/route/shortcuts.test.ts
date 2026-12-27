// apps/game-client/src/features/worldmap/route/shortcuts.test.ts
// Which recorded casts a route may use: the level rule and the ocean rule of Gate, and what failed.
import type { GateRecord } from './gateRecords';
import { MAX_SHORTCUT_LANDINGS, SHORTCUT_COST, usableShortcuts, type ShortcutContext } from './shortcuts';

const record = (patch: Partial<GateRecord> = {}): GateRecord => ({
  spell: 'gate',
  command: 'cast gate keeper',
  gatepostName: 'tower keeper',
  areaId: 'near',
  landingRoomIds: ['t1', 't2'],
  at: 100,
  ...patch,
});
const context = (patch: Partial<ShortcutContext> = {}): ShortcutContext => ({
  level: 20,
  continent: 'c1',
  continentOf: (areaId) => (areaId === 'far' ? 'c2' : 'c1'),
  failed: new Map(),
  ...patch,
});

describe('usable shortcuts', () => {
  it('offers a record as a step to its first landing room, with what to type', () => {
    expect(usableShortcuts([record()], context())).toEqual([
      {
        to: 't1',
        areaId: 'near',
        cost: SHORTCUT_COST,
        shortcut: { spell: 'gate', command: 'cast gate keeper', label: 'cast gate keeper' },
      },
    ]);
  });

  it('says both lines of a portal or nexus', () => {
    const [portal] = usableShortcuts(
      [record({ spell: 'portal', command: 'cast portal keeper', enter: 'enter portal' })],
      context(),
    );
    expect(portal.shortcut).toEqual({
      spell: 'portal',
      command: 'cast portal keeper',
      label: 'cast portal keeper, then enter portal',
      then: 'enter portal',
    });
  });

  it.each<[string, Partial<GateRecord>, Partial<ShortcutContext>, number]>([
    ['gate, three levels above', { recommendedLevel: 23 }, {}, 1],
    ['gate, four levels above', { recommendedLevel: 24 }, {}, 0],
    ['gate, level not known', { recommendedLevel: 5 }, { level: null }, 0],
    ['gate, no recommended level, level not known', {}, { level: null }, 1],
    ['gate across an ocean', { areaId: 'far' }, {}, 0],
    [
      'portal far above and across an ocean',
      { spell: 'portal', enter: 'enter portal', recommendedLevel: 51, areaId: 'far' },
      {},
      1,
    ],
    ['nexus, level not known', { spell: 'nexus', enter: 'enter portal', recommendedLevel: 51 }, { level: null }, 1],
  ])('%s', (_name, patch, change, count) => {
    expect(usableShortcuts([record(patch)], context(change))).toHaveLength(count);
  });

  it('leaves out a cast that failed since its last success, and takes it back after a newer one', () => {
    const failed = new Map([['cast gate keeper', 150]]);
    expect(usableShortcuts([record({ at: 100 })], context({ failed }))).toEqual([]);
    expect(usableShortcuts([record({ at: 200 })], context({ failed }))).toHaveLength(1);
  });

  it('keeps the newer of two that land in one room, and no more landings than the site takes', () => {
    const [one] = usableShortcuts(
      [record({ command: 'old', at: 1 }), record({ command: 'new', gatepostName: 'x', at: 2 })],
      context(),
    );
    expect(one.shortcut.command).toBe('new');
    const many = Array.from({ length: MAX_SHORTCUT_LANDINGS + 5 }, (_, i) =>
      record({ gatepostName: `g${i}`, landingRoomIds: [`r${i}`] }),
    );
    expect(usableShortcuts(many, context())).toHaveLength(MAX_SHORTCUT_LANDINGS);
  });
});

describe('the spells a route is allowed to use', () => {
  const portal = record({ spell: 'portal', command: 'cast portal keeper', areaId: 'far', landingRoomIds: ['p1'] });
  const gate = record({ command: 'cast gate keeper', landingRoomIds: ['g1'] });

  it('uses every spell when none is ruled out', () => {
    expect(usableShortcuts([gate, portal], context()).map((s) => s.shortcut.spell)).toEqual(['gate', 'portal']);
  });

  it('leaves out a spell the player switched off, and only that one', () => {
    expect(usableShortcuts([gate, portal], context({ allow: { portal: false } })).map((s) => s.shortcut.spell)).toEqual(
      ['gate'],
    );
    expect(usableShortcuts([gate, portal], context({ allow: { gate: false } })).map((s) => s.shortcut.spell)).toEqual([
      'portal',
    ]);
    expect(usableShortcuts([gate, portal], context({ allow: { gate: false, portal: false } }))).toEqual([]);
  });

  it('crosses continents with a portal, and never with a gate', () => {
    const farGate = record({ areaId: 'far', landingRoomIds: ['f1'] });
    expect(usableShortcuts([farGate], context())).toEqual([]);
    expect(usableShortcuts([portal], context())).toHaveLength(1);
  });
});
