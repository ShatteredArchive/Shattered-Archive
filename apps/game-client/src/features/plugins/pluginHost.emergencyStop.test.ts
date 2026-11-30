// The plugin host under the emergency stop: every enabled plugin gets it, a failing one does not hold the others back, and
// the reaction plugins go on answering the game.
import type { IPluginModule } from '@shatteredarchive/types-client';
import { holdEmergencyStopForTests, resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { createStandupPlugin } from './core-plugins/standup.plugin';
import { PluginHost } from './pluginHost';

const plugin = (id: string, name: string, onStop?: IPluginModule['onEmergencyStop']): IPluginModule => ({
  manifest: { id, name, version: '1.0.0' },
  onEmergencyStop: onStop,
});

function hostWith(...modules: IPluginModule[]) {
  const host = new PluginHost();
  host.setConnection('dsl-mud');
  for (const m of modules) {
    host.registerModule(m);
    host.enable(m.manifest.id);
  }
  return host;
}

it('is empty before there is a connection', () => {
  expect(new PluginHost().emergencyStop()).toEqual([]);
});

it('names only the enabled plugins that stopped something', () => {
  const disabled = jest.fn(() => true);
  const host = hostWith(
    plugin('a', 'Job A', () => true),
    plugin('b', 'Idle B', () => false),
    plugin('c', 'No hook C'),
  );
  host.registerModule(plugin('d', 'Disabled D', disabled));

  expect(host.emergencyStop()).toEqual(['Job A']);
  expect(disabled).not.toHaveBeenCalled();
});

it('uses the id for a plugin without a name, whether it stopped or failed to', () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  const host = hostWith(
    plugin('nameless', '', () => true),
    plugin('broken', '', () => {
      throw new Error('boom');
    }),
  );

  expect(host.emergencyStop()).toEqual(['nameless', 'broken (could not be stopped)']);
  error.mockRestore();
});

it('still stops the others when one throws, and names the one that may still be running', () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  const host = hostWith(
    plugin('bad', 'Bad', () => {
      throw new Error('boom');
    }),
    plugin('good', 'Good', () => true),
  );

  expect(host.emergencyStop()).toEqual(['Bad (could not be stopped)', 'Good']);
  error.mockRestore();
});

it('is reached by the global stop through its registration', () => {
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const stop = require('../emergencyStop/emergencyStop') as typeof import('../emergencyStop/emergencyStop');
    const { pluginHost } = require('./pluginHost') as typeof import('./pluginHost');
    /* eslint-enable @typescript-eslint/no-require-imports */
    expect(stop.engageEmergencyStop()).toEqual([]);

    pluginHost.setConnection('dsl-mud');
    pluginHost.registerModule(plugin('one', 'One', () => true));
    pluginHost.registerModule(plugin('two', 'Two', () => true));
    pluginHost.enable('one');
    pluginHost.enable('two');

    expect(stop.engageEmergencyStop()).toEqual(['One, Two']);
    pluginHost.shutdown();
  });
});

it('leaves a reaction plugin answering the game while held (E21)', () => {
  const sent: string[] = [];
  const standup = createStandupPlugin();
  const api = {
    getConfig: () => ({ ...standup.configSchema!.defaults }),
    sendCommand: (c: string) => sent.push(c),
    log: () => {},
  };
  resetEmergencyStopForTests();
  holdEmergencyStopForTests();

  standup.onEvent!(api as never, { name: 'shatteredarchive:raw-data', payload: { text: 'You are knocked down!' } });

  expect(standup.onEmergencyStop).toBeUndefined();
  expect(sent).toEqual(['~st']);
  resetEmergencyStopForTests();
});
