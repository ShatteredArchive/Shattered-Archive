// The quest bot's Shadow clan hall paths: recall lands on "A Dusty Trail near a Stone Wall" and the hall is Chamber of Repose
// behind the Eclipse Tower's MIRROR (the orb leads to a different hall). Every step below was walked in the game logs
// (2026-04 .. 2026-12-06); the tower's door and the gate south of the trail's end are sometimes shut, hence the opens.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { createQuestBotPlugin } from './questEngineTestKit';

const RECALL_TO_TOWER = ['s', 'e', 'e', 'e', 's', 's', 's', 's', 's', 's', 'open west', 'w', 'u', 'enter mirror'];
// Recall -> the outer trail -> the road -> the East Gate -> west along Guillotine Road -> north up Royal Avenue -> Room of Holy Ceremony: the
// walk the player did 26 times in the logs of 2026-12-18 to 12-25, 18 moves (the loop through King's Way was 33).
const QUEST_MASTER_FROM_RECALL = [
  ...['se', 'e', 'e', 's', 's', 's', 's', 's', 'w', 'w', 'w', 'w', 'w'],
  ...['n', 'n', 'n', 'n', 'nw'],
];
// Quest master -> out through the city and the east gate to the Eclipse Tower, then up and through the mirror.
const QUEST_MASTER_TO_TOWER = ['se', 's', 's', 's', 's', 'e', 'e', 'e', 'e', 'e', 's'];
const QUEST_MASTER_TO_PORTAL_ROOM = [...QUEST_MASTER_TO_TOWER, 'open west', 'w', 'u', 'enter mirror', 'n'];

function setup(config: Record<string, unknown> = {}) {
  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = { ...plugin.configSchema!.defaults, homeLocation: 'shadow', ...config };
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

it('walks from recall to the quest master by the East Gate, as the player does, then asks for the quest', () => {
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
  bot.line('Next quest in 5 min 0 sec.\r\n'); // refused: the bot is waiting in the hall for the quest-again line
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

it.each([
  ['no earplugs container is set: the helmet was never taken off, so there is no helm to put on, and the way ends at the mirror', {}, []],
  [
    'the earplugs container is set: the helmet goes back on at the end',
    { beeContainer: 'shelf' },
    ['wear helm'],
  ],
  [
    'the player set commands for the end (split on ; and on lines, blanks dropped), sent after the helmet',
    { beeContainer: 'shelf', afterQuestCommands: 'land; rest blanket\n\n  sleep ;' },
    ['wear helm', 'land', 'rest blanket', 'sleep'],
  ],
])('rests in the hall after three failed quests, and %s', (_why, config, rest) => {
  const bot = setup(config);
  bot.alias('pq start');
  for (let i = 0; i < 3; i++) {
    // three quests in a row to a place the bot cannot walk to: each is cleared and asked for again after 45 s
    bot.line('You ask the questmaster for a quest.');
    bot.line("The questmaster says 'Look in the general vicinity of nowhere at all for a hole!'");
    bot.line('May the gods go with you!');
    jest.advanceTimersByTime(45_000);
  }
  bot.sendCommand.mockClear();

  bot.line('You can now quest again.');

  const sent = bot.sent();
  const recall = sent.indexOf('recall');
  const hall = sent.slice(recall).findIndex((c) => c === RECALL_TO_TOWER[0]) + recall;
  expect(sent.slice(hall, hall + RECALL_TO_TOWER.length)).toEqual(RECALL_TO_TOWER);
  expect(sent.slice(hall + RECALL_TO_TOWER.length)).toEqual(rest);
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
