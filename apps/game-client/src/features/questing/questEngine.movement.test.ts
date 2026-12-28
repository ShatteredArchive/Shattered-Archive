// The quest bot and its movement points: a walk that follows a recall starts once a refresh has worked (or has failed as often as the
// setting allows), the points being read from every prompt. What is asserted is what the bot sends to the game and when.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { HOME_PATHS } from './questHomes';
import { createQuestBotPlugin } from './questEngineTestKit';

function setup(config: Record<string, unknown> = {}) {
  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = { ...plugin.configSchema!.defaults, ...config };
  const sendCommand = jest.fn();
  const writeTerminal = jest.fn();
  const handlers = new Map<string, () => void>();
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn(),
    sendCommand,
    writeTerminal,
    log: jest.fn(),
    onEvent: (name: string, cb: () => void) => {
      handlers.set(name, cb);
      return () => {};
    },
  } as unknown as PluginRuntimeApi;
  plugin.onEnable!(api);
  const alias = (cmd: string) => plugin.onAlias!(api, cmd);
  const line = (text: string) =>
    plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText: `${text}\r\n` } });
  const charData = (payload: Record<string, unknown>) => plugin.onEvent!(api, { name: 'game:char-data', payload });
  const points = (move: number, max = 100) => charData({ move, max_move: max });
  const sent = () => sendCommand.mock.calls.map((c) => String(c[0]));
  const said = () =>
    writeTerminal.mock.calls.map((c) =>
      String(c[0])
        .replace(/\{[A-Za-z]/g, '')
        .replace(/\n$/, ''),
    );
  const refreshes = () => sent().filter((c) => c === 'cast refresh').length;
  const walked = () => sent().includes(HOME_PATHS.wargar.quest_master[0]) && sent().includes('pq request find');
  return { handlers, plugin, api, alias, line, charData, points, sent, said, refreshes, walked, sendCommand };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('a start with the movement points known', () => {
  it('walks at once, with no cast, when movement is above a third of the maximum', () => {
    const bot = setup();
    bot.points(80);
    bot.alias('pq start');
    expect(bot.refreshes()).toBe(0);
    expect(bot.walked()).toBe(true);
  });

  it('casts once and walks nothing until the game says it worked and the prompt shows the points', () => {
    const bot = setup();
    bot.points(10);
    bot.alias('pq start');
    expect(bot.sent()).toEqual(['recall', 'cast refresh']);

    bot.line('You feel less tired.');
    expect(bot.walked()).toBe(false); // the points are read from the prompt that follows

    bot.points(95);
    expect(bot.refreshes()).toBe(1);
    expect(bot.walked()).toBe(true);
    expect(bot.sent().slice(-1)).toEqual(['pq request find']);
  });

  it('casts again when the answer left movement low, and goes on once it is not', () => {
    const bot = setup();
    bot.points(10);
    bot.alias('pq start');
    bot.line('You feel less tired.');
    bot.points(25);
    expect(bot.refreshes()).toBe(2);
    expect(bot.walked()).toBe(false);
    bot.line('You feel fully refreshed!');
    bot.points(100);
    expect(bot.walked()).toBe(true);
    expect(bot.refreshes()).toBe(2);
  });

  it('goes on and says so when movement is still low after the casts the setting allows', () => {
    const bot = setup({ buffRetries: '2' });
    bot.points(10);
    bot.alias('pq start');
    bot.line('You feel less tired.');
    bot.points(20);
    bot.line('You feel less tired.');
    bot.points(30);
    expect(bot.refreshes()).toBe(2);
    expect(bot.walked()).toBe(true);
    expect(bot.said().join('\n')).toContain('Movement is still low after 2 cast(s): going on with 30/100.');
  });

  it('casts again when the cast failed, and goes on and says so after the casts allowed', () => {
    const bot = setup({ buffRetries: '2' });
    bot.points(10);
    bot.alias('pq start');
    bot.line('You lost your concentration.');
    expect(bot.refreshes()).toBe(2);
    expect(bot.walked()).toBe(false);
    bot.line('You lost your concentration.');
    expect(bot.walked()).toBe(true);
    expect(bot.said().join('\n')).toContain(
      'Movement could not be refreshed (the cast failed, 2 cast(s)): going on with 10/100.',
    );
  });

  it('counts no answer as a failed cast after 4 seconds, and an answer without a prompt as worked', () => {
    const bot = setup({ buffRetries: '2' });
    bot.points(10);
    bot.alias('pq start');
    jest.advanceTimersByTime(3_999);
    expect(bot.refreshes()).toBe(1);
    jest.advanceTimersByTime(1);
    expect(bot.refreshes()).toBe(2);
    jest.advanceTimersByTime(4_000);
    expect(bot.walked()).toBe(true);
    expect(bot.said().join('\n')).toContain('the game did not answer, 2 cast(s)');

    const other = setup();
    other.points(10);
    other.alias('pq start');
    other.line('You feel less tired.'); // the prompt never comes: the timer decides from the points it has (still low: casts again)
    jest.advanceTimersByTime(4_000);
    expect(other.refreshes()).toBe(2);
  });

  it('goes on at once, saying so, when there is not enough mana', () => {
    const bot = setup();
    bot.points(10);
    bot.alias('pq start');
    bot.line("You don't have enough mana.");
    expect(bot.refreshes()).toBe(1);
    expect(bot.walked()).toBe(true);
    expect(bot.said().join('\n')).toContain('Not enough mana to refresh movement: going on.');
  });

  it('uses the percent setting: 45 of 100 is refreshed at 50 and not at the default', () => {
    const half = setup({ moveRefreshBelow: '50' });
    half.points(45);
    half.alias('pq start');
    expect(half.refreshes()).toBe(1);

    const normal = setup();
    normal.points(45);
    normal.alias('pq start');
    expect(normal.refreshes()).toBe(0);
    expect(normal.walked()).toBe(true);
  });

  it('keeps the old two casts and goes on when no prompt has been read yet', () => {
    const bot = setup();
    bot.alias('pq start');
    expect(bot.refreshes()).toBe(2);
    expect(bot.walked()).toBe(true);
  });
});

describe('a walk waiting for a refresh is dropped by every stop', () => {
  it('pq stop: nothing is sent when the timers run', () => {
    const bot = setup();
    bot.points(10);
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    bot.line('You feel less tired.');
    bot.points(95);
    jest.advanceTimersByTime(60_000);
    expect(bot.sendCommand).not.toHaveBeenCalled();
  });

  it('a fight: the bot stands down and the waiting walk is not sent', () => {
    const bot = setup();
    bot.points(10);
    bot.alias('pq start');
    bot.charData({ is_fighting: true });
    bot.sendCommand.mockClear();
    bot.line('You feel less tired.');
    bot.points(95);
    expect(bot.walked()).toBe(false);
    expect(bot.sendCommand).not.toHaveBeenCalled();
  });

  it('a dropped connection forgets the points: the next start casts the old two', () => {
    const bot = setup();
    bot.points(10);
    bot.alias('pq start');
    bot.handlers.get('game:remote-server:close')!();
    bot.sendCommand.mockClear();
    bot.alias('pq start');
    expect(bot.refreshes()).toBe(2);
  });
});
