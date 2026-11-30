// apps/game-client/src/features/autoleveling/autoleveling-condition-fields.test.ts
//
// The condition chain, its match mode and the recast duration on buff and fight rows: stored, validated on the way in, carried to
// the engine's actions, and kept (or dropped) when a buff row changes its recast mode.

import { buffRowForGate } from './autoleveling-class-defaults';
import { memoryKvStore } from './autoleveling-idb';
import {
  __setUserDataStoreForTests,
  exportAll,
  getBuffOverlay,
  getFightOverlay,
  importRecords,
  normalizeRecord,
  setBuffOverlay,
  setFightOverlay,
  type BuffRow,
} from './autoleveling-user-data';
import { draftToConfig, type ConfigDraft } from './autoleveling-wizard-config';

const more = [
  { kind: 'vitals' as const, stat: 'mp' as const, op: 'above' as const, pct: 20 },
  { kind: 'enemy' as const, op: 'below' as const, band: 30 as const },
];

const chained = {
  label: 'Sanctuary',
  cmd: "cast 'sanctuary'",
  affect: 'sanctuary',
  vitalsGate: { stat: 'hp' as const, op: 'below' as const, pct: 50 },
  moreConditions: more,
  conditionMatch: 'any' as const,
  recastAtTicks: 0,
};

const normalized = (data: unknown[]) => normalizeRecord({ id: 'buff:a', kind: 'buff', areaSlug: 'a', updatedAt: 1, data })?.data;

describe('storing and reading (C9, C11, C13)', () => {
  it('survive the editor setters, a cloud import and the export that follows', async () => {
    __setUserDataStoreForTests(memoryKvStore());
    await setBuffOverlay('area-a', [chained]);
    expect(await getBuffOverlay('area-a')).toEqual([chained]);
    const fight = { cmd: 'kick', cooldownSec: 0, moreConditions: more, conditionMatch: 'any' as const };
    await setFightOverlay('area-a', 'Warrior', [fight]);
    expect(await getFightOverlay('area-a', 'Warrior')).toEqual([fight]);

    __setUserDataStoreForTests(memoryKvStore());
    await importRecords([{ id: 'buff:area-a', kind: 'buff', areaSlug: 'area-a', data: [chained], updatedAt: 5 }]);
    expect((await exportAll()).find((r) => r.id === 'buff:area-a')?.data).toEqual([chained]);
  });

  it('an untouched row gains none of the new keys', () => {
    expect(normalized([{ label: 'x', cmd: 'y' }])).toEqual([{ label: 'x', cmd: 'y' }]);
  });
});

describe('what cannot be read is dropped from the row, never the row itself (E10)', () => {
  it('drops only the unreadable entries of a chain, keeping the order of the rest', () => {
    const bad = [
      null,
      'hp below 5',
      { kind: 'weather', op: 'below', pct: 1 },
      { kind: 'vitals', stat: 'xp', op: 'below', pct: 1 },
      { kind: 'vitals', stat: 'hp', op: 'near', pct: 1 },
      { kind: 'vitals', stat: 'hp', op: 'below', pct: Number.NaN },
      { kind: 'vitals', stat: 'hp', op: 'below', pct: -1 },
      { kind: 'vitals', stat: 'hp', op: 'below', pct: 101 },
      { kind: 'vitals', stat: 'hp', op: 'below', pct: '40' },
      { kind: 'enemy', op: 'below', band: 42 },
      { kind: 'enemy', op: 'near', band: 50 },
    ];
    expect(normalized([{ label: 'x', cmd: 'y', moreConditions: [more[0], ...bad, more[1]] }])).toEqual([
      { label: 'x', cmd: 'y', moreConditions: more },
    ]);
    for (const moreConditions of [bad, 'all of them', [], null, {}]) {
      expect(normalized([{ label: 'x', cmd: 'y', moreConditions }])).toEqual([{ label: 'x', cmd: 'y' }]);
    }
  });

  it('keeps at most eight readable conditions, and both ends of the percentage range', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ kind: 'vitals', stat: 'hp', op: 'below', pct: i }));
    const [row] = normalized([{ label: 'x', cmd: 'y', moreConditions: [{ kind: 'nope' }, ...many] }]) as BuffRow[];
    expect(row.moreConditions).toHaveLength(8);
    expect(row.moreConditions?.[7]).toEqual({ kind: 'vitals', stat: 'hp', op: 'below', pct: 7 });
    const edges = [
      { kind: 'vitals', stat: 'mv', op: 'above', pct: 0 },
      { kind: 'vitals', stat: 'mv', op: 'below', pct: 100 },
    ];
    expect(normalized([{ label: 'x', cmd: 'y', moreConditions: edges }])).toEqual([{ label: 'x', cmd: 'y', moreConditions: edges }]);
  });

  it('only stores "any" as a match mode (SETTINGS-01)', () => {
    for (const conditionMatch of ['all', 'ANY', true, 1]) {
      expect(normalized([{ label: 'x', cmd: 'y', conditionMatch }])).toEqual([{ label: 'x', cmd: 'y' }]);
    }
    expect(normalized([{ label: 'x', cmd: 'y', conditionMatch: 'any' }])).toEqual([{ label: 'x', cmd: 'y', conditionMatch: 'any' }]);
  });

  it('keeps a recast duration from 0 to 999 whole ticks and drops anything else', () => {
    for (const recastAtTicks of [0, 1, 999]) {
      expect(normalized([{ label: 'x', cmd: 'y', recastAtTicks }])).toEqual([{ label: 'x', cmd: 'y', recastAtTicks }]);
    }
    for (const recastAtTicks of [-1, 1000, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '3', null]) {
      expect(normalized([{ label: 'x', cmd: 'y', recastAtTicks }])).toEqual([{ label: 'x', cmd: 'y' }]);
    }
  });
});

describe('switching the recast mode (C12)', () => {
  it('keeps the conditions and drops the duration outside affect mode', () => {
    for (const mode of ['ticks', 'always'] as const) {
      const next = buffRowForGate(chained, mode);
      expect(next.moreConditions).toEqual(more);
      expect(next.conditionMatch).toBe('any');
      expect(next).not.toHaveProperty('recastAtTicks');
    }
    expect(buffRowForGate(chained, 'affect').recastAtTicks).toBe(0);
  });
});

describe('the wizard config carries chains and the duration', () => {
  const draftOf = (over: Partial<ConfigDraft>): ConfigDraft => ({
    area: null,
    targets: [],
    mode: 'auto_level',
    loopRounds: true,
    initiationCommand: '',
    buffs: [],
    fightCommands: [],
    ...over,
  });
  const chain = {
    moreConditions: [{ kind: 'vitals' as const, stat: 'mp' as const, op: 'above' as const, pct: 20 }],
    conditionMatch: 'any' as const,
  };

  it('carries them on every action kind a row can become; a duration of 0 is carried', () => {
    const cfg = draftToConfig(
      draftOf({
        buffs: [
          { label: 'Haste', cmd: "cast 'haste'", affect: 'haste', recastAtTicks: 0, ...chain },
          { label: 'Berserk', cmd: 'berserk', refreshTicks: 3, ...chain },
          { label: 'Dark Heal', cmd: "cast 'dark heal'", ...chain },
        ],
        fightCommands: [
          { cmd: 'kick', cooldownSec: 0, ...chain },
          { cmd: 'bash', cooldownSec: 4, ...chain },
        ],
      }),
    );
    const all = [...cfg.steps.start.pre, ...cfg.steps.fight.exec];
    expect(all.map((a) => a.kind)).toEqual(['if_affect_missing', 'send_every_ticks', 'send', 'send', 'send_cooldown']);
    for (const a of all) expect(a).toMatchObject(chain);
    expect(cfg.steps.start.pre[0]).toMatchObject({ atTicks: 0 });
  });

  it('adds no key a row does not carry, and no duration outside the affect mode', () => {
    const cfg = draftToConfig(
      draftOf({
        buffs: [
          { label: 'Armor', cmd: "cast 'armor'", affect: 'armor', moreConditions: [] },
          { label: 'Berserk', cmd: 'berserk', refreshTicks: 3, recastAtTicks: 4 },
          { label: 'Dark Heal', cmd: "cast 'dark heal'", recastAtTicks: 4 },
        ],
        fightCommands: [{ cmd: 'kick', cooldownSec: 0 }],
      }),
    );
    for (const a of [...cfg.steps.start.pre, ...cfg.steps.fight.exec]) {
      for (const key of ['atTicks', 'moreConditions', 'conditionMatch']) expect(a).not.toHaveProperty(key);
    }
  });
});
