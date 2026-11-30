// The gourd helper under the emergency stop: the scan ends; what was found stays; the player's own gourd commands work.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { holdEmergencyStopForTests, resetEmergencyStopForTests, runAsScript } from '../../emergencyStop/emergencyStop';
import { createGourdPlugin } from './gourd.plugin';

function setup() {
  const plugin = createGourdPlugin();
  const sendCommand = jest.fn();
  const log = jest.fn();
  let onRaw: (payload: unknown) => void = () => {};
  const api = {
    getConfig: () => ({}),
    sendCommand,
    log,
    onEvent: (_name: string, handler: (payload: unknown) => void) => {
      onRaw = handler;
      return () => {};
    },
  } as unknown as PluginRuntimeApi;
  const cleanup = plugin.onEnable!(api) as () => void;
  return {
    sendCommand,
    log,
    cleanup,
    alias: (cmd: string) => plugin.onAlias!(api, cmd),
    line: (rawText: string) => onRaw({ rawText }),
    stop: () => plugin.onEmergencyStop!(api),
  };
}

beforeEach(() => resetEmergencyStopForTests());

it('ends a scan, sends nothing, and a late lore reply asks for no further gourd (C4, E8)', () => {
  const t = setup();
  t.alias('scan gourds');
  expect(t.sendCommand).toHaveBeenCalledWith('lore 1.gourd');
  t.sendCommand.mockClear();

  expect(t.stop()).toBe(true);
  t.line('You do not see that here.');

  expect(t.sendCommand).not.toHaveBeenCalled();
  t.cleanup();
});

it('reports nothing when no scan is running', () => {
  const t = setup();

  expect(t.stop()).toBe(false);
  t.cleanup();
});

it('refuses a scan from a script delayed command while held, but not a quaff, which is one command (E14)', () => {
  const t = setup();
  holdEmergencyStopForTests();

  runAsScript(() => t.alias('scan gourds'));
  expect(t.sendCommand).not.toHaveBeenCalled();
  expect(t.log.mock.calls.filter((c) => String(c[0]).includes('Not started'))).toHaveLength(1);

  runAsScript(() => t.alias('gq heal'));
  expect(t.sendCommand.mock.calls).toEqual([['quaff heal']]);

  t.alias('scan gourds');
  expect(t.sendCommand).toHaveBeenLastCalledWith('lore 1.gourd');
  t.cleanup();
});
