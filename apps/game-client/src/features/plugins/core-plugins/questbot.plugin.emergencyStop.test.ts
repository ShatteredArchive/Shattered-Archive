// The quest bot under the emergency stop: nothing it was waiting for may bring it back, and its stopper sends nothing.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { holdEmergencyStopForTests, resetEmergencyStopForTests, runAsScript } from '../../emergencyStop/emergencyStop';
import { createQuestBotPlugin } from './questbot.plugin';

type Script = { id: string; group: string; enabled: boolean };

function setup() {
  const scripts: Script[] = [{ id: 'kd1', group: 'Knockdown', enabled: true }];
  (window as any).__SA_RUNTIME__ = {
    runtime: {
      getAllScripts: () => scripts.map((s) => ({ ...s })),
      upsertScript: (next: Script) => Object.assign(scripts.find((s) => s.id === next.id)!, next),
      cancelDoAfterTimers: jest.fn(),
    },
  };

  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = { ...plugin.configSchema!.defaults };
  const sendCommand = jest.fn();
  const writeTerminal = jest.fn();
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn(),
    sendCommand,
    writeTerminal,
    log: jest.fn(),
    onEvent: () => () => {},
  } as unknown as PluginRuntimeApi;

  const alias = (cmd: string) => plugin.onAlias!(api, cmd);
  const line = (rawText: string) => plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText } });
  const fighting = (is_fighting: boolean) => plugin.onEvent!(api, { name: 'game:char-data', payload: { is_fighting } });
  const lines = () => writeTerminal.mock.calls.map((c) => String(c[0]));
  const status = () => {
    alias('pq status');
    return lines().at(-1)!;
  };
  const stop = () => plugin.onEmergencyStop!(api);

  return { scripts, alias, line, fighting, lines, status, stop, sendCommand };
}

/** Every line and event that would make a running bot send its next step, then every timer. */
function deliverEverything(bot: ReturnType<typeof setup>) {
  bot.line('You ask the questmaster for a quest.');
  bot.line("The questmaster says 'Vile thieves have stolen the Crown Jewels from the royal treasury!'");
  bot.line("The questmaster says 'Look in the general vicinity of somewhere for a room!'");
  bot.line('May the gods go with you!');
  bot.line('You can now quest again.');
  bot.line('You get the Crown Jewels.');
  bot.line('You hand the Crown Jewels to the taskmaster.');
  bot.fighting(true);
  bot.fighting(false);
  jest.advanceTimersByTime(300_000);
}

beforeEach(() => {
  jest.useFakeTimers();
  resetEmergencyStopForTests();
});
afterEach(() => {
  jest.useRealTimers();
  delete (window as any).__SA_RUNTIME__;
});

it('stops a bot waiting for its assignment, sends nothing, and gives back the knockdown triggers (E8, E19)', () => {
  const bot = setup();
  bot.alias('pq start');
  expect(bot.scripts[0].enabled).toBe(false);
  bot.sendCommand.mockClear();

  expect(bot.stop()).toBe(true);
  deliverEverything(bot);

  expect(bot.sendCommand).not.toHaveBeenCalled();
  expect(bot.status()).toContain('running={Wfalse');
  expect(bot.scripts[0].enabled).toBe(true);
});

it('cancels the 30 s resume after a fight (C4)', () => {
  const bot = setup();
  bot.alias('pq start');
  bot.fighting(true);
  bot.fighting(false); // the resume is armed
  bot.sendCommand.mockClear();

  expect(bot.stop()).toBe(true);
  jest.advanceTimersByTime(120_000);

  expect(bot.sendCommand).not.toHaveBeenCalled();
  expect(bot.status()).toContain('running={Wfalse');
});

it('does not resume when the fight it stood down for ends after the stop (C4)', () => {
  const bot = setup();
  bot.alias('pq start');
  bot.fighting(true);
  bot.sendCommand.mockClear();

  expect(bot.stop()).toBe(true);
  bot.fighting(false);
  jest.advanceTimersByTime(120_000);

  expect(bot.sendCommand).not.toHaveBeenCalled();
});

it('cancels the 45 s retry after a bad quest (C4)', () => {
  const bot = setup();
  bot.alias('pq start');
  bot.line('You ask the questmaster for a quest.');
  bot.line('May the gods go with you!'); // no area was captured: it clears the quest and arms a retry
  expect(bot.sendCommand).toHaveBeenCalledWith('pq clear');
  bot.sendCommand.mockClear();

  expect(bot.stop()).toBe(true);
  jest.advanceTimersByTime(120_000);

  expect(bot.sendCommand).not.toHaveBeenCalled();
});

it('reports nothing for an idle bot, and still gives back triggers a PK interrupt left disabled (E19)', () => {
  const bot = setup();
  expect(bot.stop()).toBe(false);

  bot.alias('pq start');
  bot.line('Help! I am being attacked by someone!');
  expect(bot.scripts[0].enabled).toBe(false);
  bot.sendCommand.mockClear();

  expect(bot.stop()).toBe(false);
  expect(bot.scripts[0].enabled).toBe(true);
  expect(bot.sendCommand).not.toHaveBeenCalled();
});

it('refuses a start from a script delayed command while held, with one line (E14)', () => {
  const bot = setup();
  holdEmergencyStopForTests();

  expect(runAsScript(() => bot.alias('pq start'))).toBe(true);

  expect(bot.sendCommand).not.toHaveBeenCalled();
  expect(bot.lines().filter((l) => l.includes('Not started: automation is stopped'))).toHaveLength(1);
  expect(bot.status()).toContain('running={Wfalse');
});

it('starts when the player types it while held, and from a script once nothing is held (E14)', () => {
  const byHand = setup();
  holdEmergencyStopForTests();
  byHand.alias('pq start');
  expect(byHand.status()).toContain('running={Wtrue');

  resetEmergencyStopForTests();
  const byScript = setup();
  runAsScript(() => byScript.alias('pq start'));
  expect(byScript.status()).toContain('running={Wtrue');
});
