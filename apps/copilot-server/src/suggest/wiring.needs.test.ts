import { JsonlStore, NeedsTracker, loadMatrix, validateLesson, validateTicket, type EscalationTicket, type Lesson } from '@shatteredarchive/copilot-core';
import { CharacterService } from '../characters/service';
import { loadConfig, type CopilotServerConfig } from '../config';
import { createFightWatch } from '../fight/watch';
import { createFakeModel } from '../models/fake';
import { Pipeline } from '../tail/pipeline';
import { MemoryFs } from '../testing/memoryFs';
import type { World } from '../world/worlds';
import { createSuggestionParts } from './wiring';

const T0 = Date.UTC(2026, 10, 5, 13, 0, 0);
const record = (type: string, payload: unknown, ms: number): string =>
  JSON.stringify({ type, subtype: '', level: 'debug', timestamp: new Date(T0 + ms).toISOString(), payload });
const connect = (ms: number): string => record('game:remote-server:connect', { host: 'h', port: 1 }, ms);
const raw = (text: string, ms: number): string => record('game:remote-server:raw', { type: 'raw', data: `${text}\r\n` }, ms);
const room = (name: string, ms: number): string => record('game:remote-server:gmcp', { type: 'gmcp', data: `room_data {"room": "${name}", "sector": "inside", "exits": ["N"]}` }, ms);
const char = (fighting: boolean, ms: number): string =>
  record('game:remote-server:gmcp', { type: 'gmcp', data: `char_data {"hp": 90, "max_hp": 100, "mana": 10, "max_mana": 10, "move": 10, "max_move": 10, "is_fighting": ${fighting}}` }, ms);

const area = {
  sections: [
    { kind: 'rooms', rooms: [{ vnum: 1, name: '{RThe Camp{x', exits: [{ door: 0, toVnum: 2, locks: 0 }] }, { vnum: 2, name: 'The Spring', exits: [] }] },
    { kind: 'objects', objects: [{ vnum: 9, name: 'fountain', shortDescr: 'a fountain', itemType: 'fountain' }] },
    { kind: 'resets', resets: [{ command: 'O', arg1: 9, arg3: 2 }] },
  ],
};

const buy = JSON.stringify({ command: 'buy bread', kind: 'spend-or-lose', sphere: 'world', rationale: 'Food.', confidence: 0.9 });
const look = JSON.stringify({ command: 'score', kind: 'info', sphere: 'world', rationale: 'Look around.', confidence: 0.9 });

async function setup(options: { world?: World; builder?: boolean; needs?: boolean; answers?: string[] } = {}) {
  const fs = new MemoryFs();
  const nowMs = T0 + 10_000;
  const characters = (await CharacterService.open({ fs, dir: '/c', matrix: loadMatrix([{ codename: 'Agate', male: 'Zorvak' }]).matrix, now: () => nowMs })).service;
  const watch = createFightWatch();
  const needs = new NeedsTracker();
  const pipeline = new Pipeline({
    onFeed: (events) => {
      watch.handle(events);
      for (const event of events) needs.feed(event);
    },
  });
  const { store: tickets } = await JsonlStore.open<EscalationTicket>({ fs, path: '/t.jsonl', validate: validateTicket });
  const { store: lessons } = await JsonlStore.open<Lesson>({ fs, path: '/l.jsonl', validate: validateLesson });
  const config: CopilotServerConfig = loadConfig({
    COPILOT_ENABLED: 'true',
    COPILOT_MODEL_BACKEND: 'fake',
    ...(options.builder === false ? {} : { COPILOT_BUILDER_URL: 'http://localhost:1', COPILOT_BUILDER_TOKEN: 't' }),
  });
  const parts = await createSuggestionParts({
    config,
    characters,
    pipeline,
    tickets,
    lessons,
    now: () => nowMs,
    model: createFakeModel(options.answers ?? [look, look]),
    fight: { watch, world: () => options.world ?? 'sandbox' },
    ...(options.needs === false ? {} : { needs }),
  });
  if (parts === undefined) throw new Error('expected parts');
  await characters.onLogin('Velmora');
  const suggested = async (...lines: string[]) => {
    await pipeline.ingest(lines);
    parts.service.poke();
    await parts.service.idle();
    return parts.service.current()[0]?.command;
  };
  return { suggested };
}

const thirsty = [connect(1000), room('The Camp', 1100), char(false, 1200), raw('You are thirsty.', 1300), raw('You are carrying:', 1400), raw('     Nothing.', 1500)];

describe('hunger and thirst in the live wiring', () => {
  let fetchSpy: jest.SpyInstance;
  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation((async (url: string) => ({
      ok: true,
      json: async () => (String(url).endsWith('/api/areas') ? { areas: [{ file: 'camp.are' }] } : { area }),
    })) as unknown as typeof fetch);
  });
  afterEach(() => fetchSpy.mockRestore());

  it('walks a thirsty character towards the fountain the Builder knows', async () => {
    expect(await (await setup()).suggested(...thirsty)).toBe('n');
  });

  it('does not show a purchase the model proposes after a refusal for lack of money', async () => {
    const t = await setup({ answers: [buy, buy] });
    const refused = raw("A merchant tells you 'You can't afford to buy a loaf'.", 1300);
    expect(await t.suggested(connect(1000), room('The Camp', 1100), char(false, 1200), refused)).toBeUndefined();
  });

  it('leaves it to the model without a need, a Builder, a tracker, a Simulacrum, a room, or out of a fight', async () => {
    const calm = [connect(1000), room('The Camp', 1100), char(false, 1200)];
    expect(await (await setup()).suggested(...calm)).toBe('score');
    expect(await (await setup({ builder: false })).suggested(...thirsty)).toBe('score');
    expect(await (await setup({ needs: false })).suggested(...thirsty)).toBe('score');
    expect(await (await setup({ world: 'dsl' })).suggested(...thirsty)).toBe('score');
    expect(await (await setup()).suggested(connect(1000), char(false, 1200), raw('You are thirsty.', 1300))).toBe('score');
    expect(await (await setup()).suggested(connect(1000), room('The Camp', 1100), char(true, 1200), raw('You are thirsty.', 1300))).toBe('score');
  });
});
