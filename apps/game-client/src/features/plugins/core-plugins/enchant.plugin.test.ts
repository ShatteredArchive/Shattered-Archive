// The enchant helper under the emergency stop: auto-casting ends and a late outcome casts nothing.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { holdEmergencyStopForTests, resetEmergencyStopForTests, runAsScript } from '../../emergencyStop/emergencyStop';
import { createEnchantPlugin } from './enchant.plugin';

function setup() {
  const plugin = createEnchantPlugin();
  const cfg: Record<string, unknown> = { items: 'fancy sword | weapon', targetLevel: 3 };
  const sendCommand = jest.fn();
  const log = jest.fn();
  let onRaw: (payload: unknown) => void = () => {};
  const api = {
    getConfig: () => cfg,
    sendCommand,
    log,
    onEvent: (_name: string, handler: (payload: unknown) => void) => {
      onRaw = handler;
      return () => {};
    },
  } as unknown as PluginRuntimeApi;
  plugin.onEnable!(api);
  return {
    sendCommand,
    log,
    alias: (cmd: string) => plugin.onAlias!(api, cmd),
    nothing: () => onRaw({ rawText: 'Nothing seemed to happen.' }),
    stop: () => plugin.onEmergencyStop!(api),
  };
}

beforeEach(() => resetEmergencyStopForTests());

it('keeps casting after a "nothing happened" while auto is on (the behaviour the stop ends)', () => {
  const t = setup();
  t.alias('enchant start');
  t.sendCommand.mockClear();

  t.nothing();

  expect(t.sendCommand).toHaveBeenCalledWith("cast 'enchant weapon' 'fancy sword'");
});

it('turns auto off, keeps the active item, sends nothing, and a late outcome casts nothing (C4, E8)', () => {
  const t = setup();
  t.alias('enchant start');
  t.sendCommand.mockClear();

  expect(t.stop()).toBe(true);
  t.nothing();

  expect(t.sendCommand).not.toHaveBeenCalled();
  t.alias('enchant show');
  expect(t.log.mock.calls.at(-1)![0]).toContain('fancy sword');
  expect(t.log.mock.calls.at(-1)![0]).not.toContain('AUTO ON');
});

it('reports nothing when auto is off', () => {
  const t = setup();

  expect(t.stop()).toBe(false);
});

it('refuses a start from a script delayed command while held, and starts when typed (E14)', () => {
  const t = setup();
  holdEmergencyStopForTests();

  runAsScript(() => t.alias('enchant start'));
  expect(t.sendCommand).not.toHaveBeenCalled();
  expect(t.log.mock.calls.filter((c) => String(c[0]).includes('Not started'))).toHaveLength(1);

  t.alias('enchant start');
  expect(t.sendCommand).toHaveBeenCalledTimes(1);
});
