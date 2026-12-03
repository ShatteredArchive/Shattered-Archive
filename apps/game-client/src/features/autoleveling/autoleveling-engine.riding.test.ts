// apps/game-client/src/features/autoleveling/autoleveling-engine.riding.test.ts
//
// The riding setting of an attack row (2026-11-29: charge needs a mount, kick is for fighting on foot): decided from the game's own
// `is_riding` in char-data, stored on the row, and carried to the engine's actions. Real window event bus (jsdom).

import { AutoLevelingEngine } from './autoleveling-engine';
import { createDefaultAutoLevelConfig } from './autoleveling-defaults';
import { memoryKvStore } from './autoleveling-idb';
import { describeRowOptions } from './autoleveling-row-text';
import type { AutoLevelAction, AutoLevelConfig } from './autoleveling-types';
import { __setUserDataStoreForTests, getFightOverlay, normalizeRecord, setFightOverlay, type FightRow } from './autoleveling-user-data';
import { draftToConfig, type ConfigDraft } from './autoleveling-wizard-config';
import { emptyDraft } from '../../components/wizard/useWizardDraft';

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));

const sent: string[] = [];
const onSend = (ev: Event) => {
  const d = (ev as CustomEvent).detail as { cmd?: unknown };
  if (d && typeof d.cmd === 'string') sent.push(d.cmd);
};
beforeEach(() => {
  sent.length = 0;
  window.addEventListener('shatteredarchive:send-command', onSend);
});
afterEach(() => window.removeEventListener('shatteredarchive:send-command', onSend));

function boundEngine() {
  const cfg: AutoLevelConfig = { ...createDefaultAutoLevelConfig(), mode: 'auto_level' };
  // Tests call private methods directly: `any` on purpose.
  const engine = new AutoLevelingEngine({ getConfig: () => cfg, setRunState: () => {} }) as any;
  engine.bind();
  return engine;
}

const riding = (is_riding: boolean) => emit('game:char-data', { is_fighting: true, is_riding });

const CHARGE: AutoLevelAction = { kind: 'send', cmd: 'charge', ridingState: 'riding' };
const KICK: AutoLevelAction = { kind: 'send', cmd: 'kick', ridingState: 'walking' };
const BASH: AutoLevelAction = { kind: 'send', cmd: 'bash' };

async function round(engine: any, actions: AutoLevelAction[] = [CHARGE, KICK, BASH]) {
  sent.length = 0;
  for (const a of actions) await engine.execAction(a, 1);
  return [...sent];
}

describe('riding gate in the engine', () => {
  it('sends the riding row only while mounted, the walking row only on foot, and an unset row always', async () => {
    const engine = boundEngine();
    riding(true);
    expect(await round(engine)).toEqual(['charge', 'bash']);
    riding(false);
    expect(await round(engine)).toEqual(['kick', 'bash']);
  });

  it('follows the flag when the mount is lost mid-fight, with no other message needed', async () => {
    const engine = boundEngine();
    riding(true);
    expect(await round(engine, [CHARGE, KICK])).toEqual(['charge']);
    riding(false);
    expect(await round(engine, [CHARGE, KICK])).toEqual(['kick']);
    riding(true);
    expect(await round(engine, [CHARGE, KICK])).toEqual(['charge']);
  });

  it('blocks nothing before the game has reported the flag, and keeps the last value when a packet leaves it out', async () => {
    const engine = boundEngine();
    expect(await round(engine)).toEqual(['charge', 'kick', 'bash']);
    riding(false);
    emit('game:char-data', { is_fighting: true, hp: 10, max_hp: 100 });
    expect(await round(engine)).toEqual(['kick', 'bash']);
  });

  it('forgets the flag when the connection drops', async () => {
    const engine = boundEngine();
    riding(false);
    emit('game:remote-server:close', {});
    expect(await round(engine, [CHARGE])).toEqual(['charge']);
  });

  it('a skipped row keeps its cooldown and its once-per-fight turn', async () => {
    const engine = boundEngine();
    const rows: AutoLevelAction[] = [
      { kind: 'send_cooldown', cmd: 'charge', cooldownSec: 600, ridingState: 'riding' },
      { kind: 'send', cmd: 'trample', onceKey: 'fight', ridingState: 'riding' },
    ];
    riding(false);
    expect(await round(engine, rows)).toEqual([]);
    riding(true);
    expect(await round(engine, rows)).toEqual(['charge', 'trample']);
  });

  it('applies on top of the conditions and the combat state', async () => {
    const engine = boundEngine();
    const row: AutoLevelAction = {
      kind: 'send',
      cmd: 'charge',
      ridingState: 'riding',
      combatState: 'in',
      conditionMatch: 'any',
      vitalsGate: { stat: 'hp', op: 'above', pct: 50 },
    };
    emit('game:char-data', { is_fighting: true, is_riding: false, hp: 90, max_hp: 100 });
    expect(await round(engine, [row])).toEqual([]);
    expect(engine.gatesHold(row)).toBe(false);
    emit('game:char-data', { is_fighting: true, is_riding: true, hp: 90, max_hp: 100 });
    expect(engine.gatesHold(row)).toBe(true);
    expect(await round(engine, [row])).toEqual(['charge']);
  });
});

describe('riding setting of a fight row: stored, checked, carried and worded', () => {
  it('survives a save and a read', async () => {
    __setUserDataStoreForTests(memoryKvStore());
    const rows: FightRow[] = [
      { cmd: 'charge', cooldownSec: 0, ridingState: 'riding' },
      { cmd: 'kick', cooldownSec: 2, ridingState: 'walking' },
    ];
    await setFightOverlay('area-a', 'Warrior', rows);
    expect(await getFightOverlay('area-a', 'Warrior')).toEqual(rows);
  });

  it('keeps both known values on rows that arrive from the cloud or a file', () => {
    const data = [
      { cmd: 'charge', cooldownSec: 0, ridingState: 'riding' },
      { cmd: 'kick', cooldownSec: 0, ridingState: 'walking' },
    ];
    const rec = normalizeRecord({ id: 'fight:a:warrior', kind: 'fight', areaSlug: 'a', className: 'warrior', updatedAt: 1, data });
    expect(rec?.data).toEqual(data);
  });

  it('drops an unknown value from the cloud and keeps the row', () => {
    const rec = normalizeRecord({
      id: 'fight:a:warrior',
      kind: 'fight',
      areaSlug: 'a',
      className: 'warrior',
      updatedAt: 1,
      data: [{ cmd: 'charge', cooldownSec: 0, ridingState: 'flying' }],
    });
    expect(rec?.data).toEqual([{ cmd: 'charge', cooldownSec: 0 }]);
  });

  it('reaches the fight actions with and without a cooldown, and stays absent on a row set to all', () => {
    const draft = {
      ...emptyDraft(),
      fightCommands: [
        { cmd: 'charge', cooldownSec: 0, ridingState: 'riding' },
        { cmd: 'kick', cooldownSec: 2, ridingState: 'walking' },
        { cmd: 'bash', cooldownSec: 0 },
      ],
    } as unknown as ConfigDraft;
    const exec = draftToConfig(draft).steps.fight.exec as unknown as Record<string, unknown>[];
    expect(exec.map((a) => [a.kind, a.cmd, a.ridingState])).toEqual([
      ['send', 'charge', 'riding'],
      ['send_cooldown', 'kick', 'walking'],
      ['send', 'bash', undefined],
    ]);
    expect(exec[2]).not.toHaveProperty('ridingState');
  });

  it('is worded for the Review step', () => {
    expect(describeRowOptions({ ridingState: 'riding' })).toEqual(['only riding']);
    expect(describeRowOptions({ combatState: 'in', ridingState: 'walking' })).toEqual(['only in combat', 'only walking']);
  });
});
