// The quest bot's routes as editable defaults: an edited route replaces the built-in one for the walks, `pq route` edits and resets
// them, and a damaged stored value falls back to the defaults instead of stopping the bot.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { persistPluginConfigPatch } from '../pluginConfigPersist';
import { questMasterPath, setQuestMasterPathProvider } from '../../questMasterPath';
import { MAX_COMMAND_LENGTH } from '../routeOverrides';
import { createQuestBotPlugin } from './questbot.plugin';

jest.mock('../pluginConfigPersist', () => ({ persistPluginConfigPatch: jest.fn() }));

function setup(config: Record<string, unknown> = {}) {
  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = { ...plugin.configSchema!.defaults, homeLocation: 'shadow', ...config };
  const sendCommand = jest.fn();
  const writeTerminal = jest.fn();
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn((patch: Record<string, unknown>) => Object.assign(cfg, patch)),
    sendCommand,
    writeTerminal,
    log: jest.fn(),
    onEvent: () => () => {},
  } as unknown as PluginRuntimeApi;
  const alias = (cmd: string) => plugin.onAlias!(api, cmd);
  const line = (rawText: string) => plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText } });
  const said = () =>
    writeTerminal.mock.calls.map((c) =>
      String(c[0])
        .replace(/\{[A-Za-z]/g, '')
        .replace(/\n$/, ''),
    );
  const stored = () => JSON.parse(String(cfg.routeOverrides));
  return {
    plugin,
    cfg,
    alias,
    line,
    said,
    sendCommand,
    stored,
    sent: () => sendCommand.mock.calls.map((c) => String(c[0])),
  };
}

beforeEach(() => {
  jest.useFakeTimers();
  (persistPluginConfigPatch as jest.Mock).mockClear();
});
afterEach(() => {
  jest.useRealTimers();
  setQuestMasterPathProvider(null);
});

describe('an edited route replaces the default in the walks', () => {
  it('walks the edited recall-to-quest-master route, and the default one when nothing is edited', () => {
    const edited = setup({ routeOverrides: JSON.stringify({ 'shadow:quest_master': ['n', 'open east', 'e'] }) });
    edited.alias('pq start');
    const sent = edited.sent();
    const at = sent.indexOf('recall');
    expect(sent.slice(at + 1).filter((c) => !c.startsWith('cast') && c !== 'recall')).toEqual([
      'n',
      'open east',
      'e',
      'pq request find',
    ]);

    const plain = setup();
    plain.alias('pq start');
    expect(plain.sent()).toContain('open south');
  });

  it("uses only the selected hall's edits", () => {
    const bot = setup({ routeOverrides: JSON.stringify({ 'wargar:quest_master': ['x'] }) });
    bot.alias('pq start');
    expect(bot.sent()).not.toContain('x');
    expect(bot.sent()).toContain('open south');
  });

  it('walks an edited area route: the port walk of a quest area replaces the built-in one', () => {
    const bot = setup({ routeOverrides: JSON.stringify({ 'area:silversand garrison:start': ['u', 'u', 'nw'] }) });
    bot.alias('pq start');
    bot.line('You ask the questmaster for a quest.');
    bot.line("The questmaster says 'Vile thieves have stolen the Crown Jewels from the royal treasury!'");
    bot.line("The questmaster says 'Look in the general vicinity of silversand garrison for silversand garrison!'");
    bot.sendCommand.mockClear();

    bot.line('May the gods go with you!');

    const sent = bot.sent();
    const alth = sent.indexOf('enter alth');
    expect(sent.slice(alth + 1, alth + 4)).toEqual(['u', 'u', 'nw']);
  });

  it('a damaged stored value is no edits at all: the bot still starts and walks the defaults', () => {
    const bot = setup({ routeOverrides: '{"shadow:quest_master": ["n"' });
    bot.alias('pq start');
    expect(bot.sent()).toContain('open south');
  });
});

describe('pq route', () => {
  it('lists the routes of the selected hall, with * on the edited ones', () => {
    const bot = setup({ routeOverrides: JSON.stringify({ 'shadow:rest_command': ['sleep'] }) });
    bot.alias('pq route list');
    const out = bot.said().join('\n');
    expect(out).toContain('shadow:quest_master');
    expect(out).toMatch(/\* shadow:rest_command/);
    expect(out).not.toMatch(/\* shadow:quest_master/);
    expect(out).not.toContain('wargar:quest_master');
  });

  it('lists the routes that match a filter, from any group, and says when none match', () => {
    const bot = setup();
    bot.alias('pq route list area:gahboom');
    expect(bot.said().join('\n')).toContain('area:gahboom hill:start');
    bot.alias('pq route list zzzzz');
    expect(bot.said().at(-1)).toContain('No route matches "zzzzz"');
  });

  it('caps a long list and says how to narrow it', () => {
    const bot = setup();
    bot.alias('pq route list :');
    expect(bot.said().join('\n')).toContain('more: add a filter');
  });

  it('set edits one route, saves it to the config, announces it to be persisted, and changes the next walk', () => {
    const bot = setup();
    bot.alias('pq route set shadow:quest_master n; open east ; e');

    expect(bot.stored()).toEqual({ 'shadow:quest_master': ['n', 'open east', 'e'] });
    expect(persistPluginConfigPatch).toHaveBeenCalledWith('questbot', {
      routeOverrides: JSON.stringify({ 'shadow:quest_master': ['n', 'open east', 'e'] }),
    });
    expect(bot.said().at(-1)).toContain('shadow:quest_master set: n; open east; e');

    bot.alias('pq start');
    expect(bot.sent()).toContain('open east');
  });

  it('set keeps the case of what was typed and finds the route whatever the case of its id', () => {
    const bot = setup();
    bot.alias("pq route set SHADOW:rest_command c 'Detect Magic'; wear helm");
    expect(bot.stored()).toEqual({ 'shadow:rest_command': ["c 'Detect Magic'", 'wear helm'] });
  });

  it('set to the default commands stores nothing, and set none makes an empty route', () => {
    const bot = setup();
    bot.alias('pq route set shadow:gem_merchant none');
    expect(bot.stored()).toEqual({ 'shadow:gem_merchant': [] });
    bot.alias('pq route set shadow:rest_command wear helm; land; rest blanket');
    expect(bot.stored()).toEqual({ 'shadow:gem_merchant': [] }); // those ARE the default rest commands

    bot.alias('pq route set shadow:gem_merchant');
    expect(bot.said().at(-1)).toContain('Usage: pq route set');
  });

  it('refuses a command that is too long, saves nothing, and says why', () => {
    const bot = setup();
    bot.alias(`pq route set shadow:quest_master ${'x'.repeat(MAX_COMMAND_LENGTH + 1)}`);
    expect(bot.cfg.routeOverrides).toBe('{}');
    expect(persistPluginConfigPatch).not.toHaveBeenCalled();
    expect(bot.said().at(-1)).toContain('Not saved');
  });

  it('show prints the current commands and, for an edited route, the default too', () => {
    const bot = setup();
    bot.alias('pq route show shadow:rest_command');
    expect(bot.said().at(-1)).toContain('shadow:rest_command: wear helm; land; rest blanket');

    bot.alias('pq route set shadow:rest_command sleep');
    bot.alias('pq route show shadow:rest_command');
    const out = bot.said();
    expect(out.at(-2)).toContain('shadow:rest_command: sleep');
    expect(out.at(-1)).toContain('default: wear helm; land; rest blanket');

    bot.alias('pq route set shadow:gem_merchant none');
    bot.alias('pq route show shadow:gem_merchant');
    expect(bot.said().at(-2)).toContain('(no commands)');
  });

  it('reset puts one route back to the default and leaves the other edits; a route that was not edited says so', () => {
    const bot = setup();
    bot.alias('pq route set shadow:rest_command sleep');
    bot.alias('pq route set shadow:quest_master n');
    bot.alias('pq route reset shadow:rest_command');

    expect(bot.stored()).toEqual({ 'shadow:quest_master': ['n'] });
    expect(bot.said().at(-1)).toContain('reset to the default');

    bot.alias('pq route reset shadow:rest_command');
    expect(bot.said().at(-1)).toContain('already follows the default');
  });

  it('reset all puts every route back, and says when there was nothing to reset', () => {
    const bot = setup();
    bot.alias('pq route set shadow:rest_command sleep');
    bot.alias('pq route set area:gahboom hill:start n');
    bot.alias('pq route reset all');
    expect(bot.cfg.routeOverrides).toBe('{}');
    expect(bot.said().at(-1)).toContain('Reset 2 edited route(s)');

    bot.alias('pq route reset all');
    expect(bot.said().at(-1)).toContain('No routes were edited');
  });

  it('names the unknown route, and with no or an unknown verb prints the usage', () => {
    const bot = setup();
    bot.alias('pq route show shadow:nope');
    expect(bot.said().at(-1)).toContain('Unknown route "shadow:nope"');
    bot.alias('pq route reset');
    expect(bot.said().at(-1)).toContain('Unknown route ""');
    bot.alias('pq route');
    expect(bot.said().at(-1)).toContain('pq route list [filter]');
    bot.alias('pq route frobnicate');
    expect(bot.said().at(-1)).toContain('pq route list [filter]');
  });

  it('an edit made while the bot is idle does not start anything', () => {
    const bot = setup();
    bot.alias('pq route set shadow:quest_master n');
    expect(bot.sent()).toEqual([]);
  });
});

describe('the Routes field of the config', () => {
  it('lists the routes of every hall and area as editable defaults, starting on the selected home location', () => {
    const { plugin } = setup();
    const field = plugin.configSchema!.fields.find((f) => f.key === 'routeOverrides');
    expect(field).toMatchObject({ type: 'routes', focusGroupFrom: 'homeLocation' });
    if (field?.type !== 'routes') throw new Error('not a routes field');
    expect(field.groups.slice(0, 5).map((g) => g.id)).toEqual(['wargar', 'thaxanos', 'shadow', 'darkonin', 'verm']);
    expect(field.routes.find((r) => r.id === 'shadow:quest_master')?.default).toContain('open south');
    expect(plugin.configSchema!.defaults).toMatchObject({ routeOverrides: '{}' });
  });
});

describe('the quest master path the route guide reads', () => {
  it('is not shared before the plugin has seen an event, and is after the first one', () => {
    const { line } = setup();
    expect(questMasterPath()).toBeNull();
    line('The wind blows.');
    expect(questMasterPath()).not.toBeNull();
  });

  it.each(['wargar', 'thaxanos', 'shadow', 'darkonin', 'verm'])(
    'gives the %s home a path of moves only, so every home can be followed over the map',
    (home) => {
      const { line } = setup({ homeLocation: home });
      line('The wind blows.');
      const path = questMasterPath();
      expect(path).not.toBeNull();
      expect(path!.directions.length).toBeGreaterThan(0);
      expect(path!.directions.every((d) => /^(n|s|e|w|u|d|ne|nw|se|sw)$/.test(d))).toBe(true);
    },
  );

  it('names the home and follows a later change of home, as the plugin walks', () => {
    const { line, cfg } = setup({ homeLocation: 'thaxanos' });
    line('The wind blows.');
    expect(questMasterPath()).toEqual({ home: 'Thaxanos', directions: ['n', 'n', 'n', 'n', 'e', 's'] });
    cfg.homeLocation = 'darkonin';
    expect(questMasterPath()).toEqual({ home: 'Darkonin', directions: ['e', 'e'] });
  });

  it('is the edited route when the player edited it, with the door to open left out', () => {
    const { line } = setup({ routeOverrides: JSON.stringify({ 'shadow:quest_master': ['n', 'open east', 'e'] }) });
    line('The wind blows.');
    expect(questMasterPath()).toEqual({ home: 'Shadow (New Thalos)', directions: ['n', 'e'] });
  });

  it('is not a path at all when the edited route holds something that is not a move', () => {
    const { line } = setup({ routeOverrides: JSON.stringify({ 'shadow:quest_master': ['n', 'c fly', 'e'] }) });
    line('The wind blows.');
    expect(questMasterPath()).toBeNull();
  });
});
