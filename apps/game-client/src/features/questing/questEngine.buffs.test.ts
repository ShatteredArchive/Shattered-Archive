// The quest bot and the travel spells (fly, pass door, invisibility): cast one at a time before the walk from the recall room, each answer
// read, what the game says is on remembered. What is asserted is what the bot sends and when the walk starts.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { HOME_PATHS } from './questHomes';
import { createQuestBotPlugin } from './questEngineTestKit';

const ALL = 'fly, pass door, invisibility';

function setup(config: Record<string, unknown> = { travelBuffs: ALL }) {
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
  const sent = () => sendCommand.mock.calls.map((c) => String(c[0]));
  const said = () =>
    writeTerminal.mock.calls
      .map((c) =>
        String(c[0])
          .replace(/\{[A-Za-z]/g, '')
          .replace(/\n$/, ''),
      )
      .join('\n');
  const casts = () => sent().filter((c) => c.startsWith('c '));
  const walked = () => sent().includes(HOME_PATHS.wargar.quest_master[0]) && sent().includes('pq request find');
  const fighting = (is_fighting: boolean) => plugin.onEvent!(api, { name: 'game:char-data', payload: { is_fighting } });
  const points = (move: number, max_move = 100) =>
    plugin.onEvent!(api, { name: 'game:char-data', payload: { move, max_move } });
  return { handlers, fighting, points, alias, line, sent, said, casts, walked, sendCommand };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('a start with travel spells wanted', () => {
  it('casts fly, then pass door, then invisibility, each after the game answered the one before, then walks and asks (E67)', () => {
    const bot = setup();
    bot.alias('pq start');
    expect(bot.casts()).toEqual(['c fly']);
    expect(bot.walked()).toBe(false);

    bot.line('Your feet rise off the ground.');
    expect(bot.casts()).toEqual(['c fly', 'c pass']);
    bot.line('You turn translucent.');
    expect(bot.casts()).toEqual(['c fly', 'c pass', 'c invis self']);
    expect(bot.walked()).toBe(false);
    bot.line('You fade out of existence.');

    expect(bot.walked()).toBe(true);
    expect(bot.sent().slice(-1)).toEqual(['pq request find']);
  });

  it('takes a cast with no answer in 2.5 seconds as a spell already on, and goes on to the next', () => {
    const bot = setup();
    bot.points(100); // movement is fine: no refresh casts are queued ahead of the spells
    bot.alias('pq start');
    jest.advanceTimersByTime(2_499);
    expect(bot.casts()).toEqual(['c fly']);
    jest.advanceTimersByTime(1);
    expect(bot.casts()).toEqual(['c fly', 'c pass']);
  });

  it('gives a cast sent behind another cast the lag of the one before it on top of the 2.5 seconds (E3)', () => {
    const bot = setup();
    bot.points(100);
    bot.alias('pq start');
    jest.advanceTimersByTime(2_500); // fly: silent on an empty queue, so on. pass is sent while fly still holds the game for 0.6 s
    expect(bot.casts()).toEqual(['c fly', 'c pass']);
    jest.advanceTimersByTime(3_099); // 2.5 s plus the 0.6 s fly still has queued
    expect(bot.casts()).toEqual(['c fly', 'c pass']);
    jest.advanceTimersByTime(1);
    expect(bot.casts()).toEqual(['c fly', 'c pass', 'c invis self']);
    jest.advanceTimersByTime(3_099);
    expect(bot.walked()).toBe(false);
    jest.advanceTimersByTime(1);
    expect(bot.walked()).toBe(true);
  });

  it('casts a spell again when the cast failed, and goes on without it, saying so, after the casts allowed', () => {
    const bot = setup({ travelBuffs: 'fly', buffRetries: '2' });
    bot.alias('pq start');
    bot.line('You lost your concentration.');
    expect(bot.casts()).toEqual(['c fly', 'c fly']);
    expect(bot.walked()).toBe(false);
    bot.line('You lost your concentration.');
    expect(bot.walked()).toBe(true);
    expect(bot.said()).toContain('fly could not be cast (2 casts failed): going on without it.');
  });

  it('a failed cast that works the second time walks on with no line about it', () => {
    const bot = setup({ travelBuffs: 'fly' });
    bot.alias('pq start');
    bot.line('You lost your concentration.');
    bot.line('Your feet rise off the ground.');
    expect(bot.walked()).toBe(true);
    expect(bot.said()).not.toContain('could not be cast');
  });

  it('goes on without a spell when there is not enough mana, saying so, and casts the next', () => {
    const bot = setup({ travelBuffs: 'fly, pass door' });
    bot.alias('pq start');
    bot.line("You don't have enough mana.");
    expect(bot.said()).toContain('fly could not be cast (not enough mana): going on without it.');
    expect(bot.casts()).toEqual(['c fly', 'c pass']);
  });

  it('casts only the spells the setting names, and none when it is empty', () => {
    const one = setup({ travelBuffs: 'Pass Door' });
    one.alias('pq start');
    expect(one.casts()).toEqual(['c pass']);

    const none = setup({ travelBuffs: '' });
    none.alias('pq start');
    expect(none.casts()).toEqual([]);
    expect(none.walked()).toBe(true);
  });
});

describe('what the game says is on', () => {
  it('is not cast again, and a spell that wore off is', () => {
    const bot = setup();
    bot.line('Your feet rise off the ground.'); // said while the bot is not running
    bot.line('You turn translucent.');
    bot.line('You fade out of existence.');
    bot.alias('pq start');
    expect(bot.casts()).toEqual([]);
    expect(bot.walked()).toBe(true);

    const worn = setup();
    worn.line('Your feet rise off the ground.');
    worn.line('You turn translucent.');
    worn.line('You fade out of existence.');
    worn.line('You are no longer invisible.');
    worn.line('You feel solid again.');
    worn.alias('pq start');
    expect(worn.casts()).toEqual(['c pass']); // fly still on; invisibility worn off but pass door is asked first
  });

  it.each([['You float gently to the ground.'], ['You slowly float to the ground.']])(
    'knows fly wore off from "%s", and casts only fly the next time',
    (wornLine) => {
      const bot = setup();
      bot.line('Your feet rise off the ground.');
      bot.line('You turn translucent.');
      bot.line('You fade out of existence.');
      bot.line(wornLine);
      bot.alias('pq start');
      expect(bot.casts()).toEqual(['c fly']);
    },
  );

  it('is cast after the movement is refreshed, never before: low movement first, then the spells, then the walk', () => {
    const bot = setup();
    bot.points(10);
    bot.alias('pq start');
    expect(bot.sent()).toContain('cast refresh');
    expect(bot.casts()).toEqual([]);
    bot.line('You feel less tired.');
    bot.points(80);
    expect(bot.casts()).toEqual(['c fly']);
    expect(bot.sent().indexOf('cast refresh')).toBeLessThan(bot.sent().indexOf('c fly'));
    expect(bot.walked()).toBe(false);
  });

  it('is forgotten when the connection drops, so the next start casts them all', () => {
    const bot = setup();
    bot.line('Your feet rise off the ground.');
    bot.line('You turn translucent.');
    bot.line('You fade out of existence.');
    bot.handlers.get('game:remote-server:close')!();
    bot.alias('pq start');
    expect(bot.casts()).toEqual(['c fly']);
  });
});

describe('a spell the player added', () => {
  const CUSTOM = "cast 'sanctuary'";

  it('is sent as the player wrote it, with the known spells, and goes on after the reply window', () => {
    const bot = setup({ travelBuffs: "c fly, " + CUSTOM });
    bot.points(100);
    bot.alias('pq start');
    bot.line('Your feet rise off the ground.');
    expect(bot.sent()).toContain(CUSTOM);
    expect(bot.walked()).toBe(false);
    jest.advanceTimersByTime(2_500);
    expect(bot.walked()).toBe(false); // the cast just before it still holds the game for 3.1 s, so silence is not yet believed
    jest.advanceTimersByTime(3_100);
    expect(bot.walked()).toBe(true);
  });

  it('is cast again for the next quest, since the game says nothing of it wearing off, while a known spell is not', () => {
    const bot = setup({ travelBuffs: "c fly, " + CUSTOM });
    bot.alias('pq start');
    bot.line('Your feet rise off the ground.');
    jest.advanceTimersByTime(2_500);
    const first = bot.sent().filter((c) => c === CUSTOM).length;
    expect(first).toBe(1);
    bot.alias('pq stop');
    bot.alias('pq start');
    jest.advanceTimersByTime(2_500);
    expect(bot.sent().filter((c) => c === CUSTOM).length).toBe(2);
    expect(bot.sent().filter((c) => c === 'c fly').length).toBe(1);
  });
});

describe('a cast waiting for its answer is dropped by a stop', () => {
  it('pq stop: the later spells and the walk are never sent', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    bot.line('Your feet rise off the ground.');
    jest.advanceTimersByTime(60_000);
    expect(bot.sendCommand).not.toHaveBeenCalled();
  });

  it('a fight: the bot stands down and nothing more is cast', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.fighting(true);
    bot.sendCommand.mockClear();
    bot.line('Your feet rise off the ground.');
    jest.advanceTimersByTime(60_000);
    expect(bot.sendCommand).not.toHaveBeenCalled();
  });
});
