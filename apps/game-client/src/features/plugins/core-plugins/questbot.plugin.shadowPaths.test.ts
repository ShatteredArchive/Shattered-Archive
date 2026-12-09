// The quest bot's Shadow clan hall paths: recall lands on "A Dusty Trail near a Stone Wall" and the hall is Chamber of Repose
// behind the Eclipse Tower's MIRROR (the orb leads to a different hall). Every step below was walked in the game logs
// (2026-04 .. 2026-12-06); the tower's door and the gate south of the trail's end are sometimes shut, hence the opens.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { createQuestBotPlugin } from './questbot.plugin';

const RECALL_TO_TOWER = ['s', 'e', 'e', 'e', 's', 's', 's', 's', 's', 's', 'open west', 'w', 'u', 'enter mirror'];
// Recall -> trail's end (gate south of it, sometimes shut) -> Northern Gates -> King's Way -> west, south round the moat, east, in by
// Palace Gates -> Room of Holy Ceremony. Going south at King's Way is the drawbridge, which leads into the palace (2026-12-06 log).
const QUEST_MASTER_FROM_RECALL = [
  ...['s', 'open south', 's', 's', 'w', 'w', 'w', 's', 's', 's', 's', 's', 's', 'e', 'e', 'e', 's', 's', 'w', 's'],
  ...['e', 'e', 'n', 'n', 'n', 'w'],
];
// Quest master -> out through the city and the east gate to the Eclipse Tower, then up and through the mirror.
const QUEST_MASTER_TO_TOWER = ['se', 's', 's', 's', 's', 'e', 'e', 'e', 'e', 'e', 's'];
const QUEST_MASTER_TO_PORTAL_ROOM = [...QUEST_MASTER_TO_TOWER, 'open west', 'w', 'u', 'enter mirror', 'n'];

function setup() {
  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = { ...plugin.configSchema!.defaults, homeLocation: 'shadow' };
  const sendCommand = jest.fn();
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn(),
    sendCommand,
    writeTerminal: jest.fn(),
    log: jest.fn(),
    onEvent: () => () => {},
  } as unknown as PluginRuntimeApi;
  const alias = (cmd: string) => plugin.onAlias!(api, cmd);
  const line = (rawText: string) => plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText } });
  const sent = () => sendCommand.mock.calls.map((c) => String(c[0]));
  return { alias, line, sendCommand, sent };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('walks from recall to the quest master the long way round the moat, then asks for the quest', () => {
  const bot = setup();
  bot.alias('pq start');

  const sent = bot.sent();
  const recall = sent.indexOf('recall');
  expect(recall).toBeGreaterThanOrEqual(0);
  const walkStart = sent.findIndex((c, i) => i > recall && c === QUEST_MASTER_FROM_RECALL[0]);
  expect(sent.slice(walkStart, walkStart + QUEST_MASTER_FROM_RECALL.length)).toEqual(QUEST_MASTER_FROM_RECALL);
  expect(sent[walkStart + QUEST_MASTER_FROM_RECALL.length]).toBe('pq request find');
});

it('walks back from the hall through the mirror, out along the trail, and on to the quest master', () => {
  const bot = setup();
  bot.alias('pq start');
  bot.sendCommand.mockClear();

  bot.line('You can now quest again.');

  const sent = bot.sent();
  const mirror = sent.indexOf('enter mirror');
  const expected = [
    'enter mirror',
    'd',
    'open east',
    'e',
    ...['n', 'n', 'n', 'n', 'n', 'n', 'w', 'w', 'w', 'n'],
    ...QUEST_MASTER_FROM_RECALL,
  ];
  expect(mirror).toBeGreaterThanOrEqual(0);
  expect(sent.slice(mirror, mirror + expected.length)).toEqual(expected);
  expect(sent).not.toContain('enter orb');
});

it('returns to the Chamber of Repose by the mirror after three failed quests', () => {
  const bot = setup();
  bot.alias('pq start');
  for (let i = 0; i < 2; i++) {
    bot.line('You can now quest again.'); // attempts 2 and 3; pq start was attempt 1
  }
  bot.sendCommand.mockClear();

  bot.line('You can now quest again.');

  const sent = bot.sent();
  const recall = sent.indexOf('recall');
  const hall = sent.slice(recall).findIndex((c) => c === RECALL_TO_TOWER[0]) + recall;
  expect(sent.slice(hall, hall + RECALL_TO_TOWER.length)).toEqual(RECALL_TO_TOWER);
  expect(sent.slice(hall + RECALL_TO_TOWER.length)).toEqual(['wear helm', 'land', 'rest blanket']);
});

describe('from the quest master to each port, via the Umbral Gateway portal room', () => {
  it.each([
    ['gahboom hill', 'philosophy guild', ['enter ark', 'e', 'e', 'e', 'e', 'e']],
    ['forbidden forest', 'a snow covered field', ['enter ice']],
    ['silversand garrison', 'silversand garrison', ['enter alth']],
    ['ghost lake', 'a deep crevice', ['enter gaming', 'enter portal']],
    ['a lost catacomb', 'main bedroom', ['enter tropica']],
  ])('%s', (area, room, portal) => {
    const bot = setup();
    bot.alias('pq start');
    bot.line('You ask the questmaster for a quest.');
    bot.line("The questmaster says 'Vile thieves have stolen the Crown Jewels from the royal treasury!'");
    bot.line(`The questmaster says 'Look in the general vicinity of ${area} for ${room}!'`);
    bot.sendCommand.mockClear();

    bot.line('May the gods go with you!');

    const expected = [...QUEST_MASTER_TO_PORTAL_ROOM, ...portal];
    expect(bot.sent().slice(0, expected.length)).toEqual(expected);
  });
});
