// A damage trigger still runs for a squelched line, but must not put the line back on the screen.
import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import { setOmitRules, setPluginOmitRules, shouldOmitLine } from './triggerOmitStore';
import { damageSuffix } from '../combat/damage/damage-suffix';
import { createColorKitPlugin } from '../plugins/core-plugins/colorkit.plugin';
import { createHighlighterPlugin } from '../plugins/core-plugins/highlighter.plugin';
import { UserScriptRuntime } from './userScriptRuntime';

const LINE = 'a red blade draws life from Brann.';
const runtime = new UserScriptRuntime({} as never);
const detect = async () => {
  const seen: { squelched?: boolean }[] = [];
  const off = ListenEvent<{ squelched?: boolean }>('event:damage', (payload) => seen.push(payload));
  await runtime.processForSpecialLines(LINE);
  off();
  return seen[0];
};

afterEach(() => setPluginOmitRules('test', []));

it('marks a damage event squelched when an omit rule hides its line', async () => {
  expect((await detect()).squelched).toBe(false);
  setPluginOmitRules('test', [{ pattern: 'draws life from' }]);
  expect((await detect()).squelched).toBe(true);
});

it('does not count a rule that only swaps the line for a coloured copy', async () => {
  setPluginOmitRules('test', [{ matchText: 'draws life', replaces: true }]);
  expect(shouldOmitLine('shatteredarchive:raw-data', LINE)).toBe(true);
  expect(shouldOmitLine('shatteredarchive:raw-data', LINE, true)).toBe(false);
  expect((await detect()).squelched).toBe(false);
});

it('drops what a trigger writes for a squelched line, and keeps it otherwise', async () => {
  const scripted = new UserScriptRuntime({ sendCommand: jest.fn() });
  scripted.setActiveConnectionId('dsl-mud');
  scripted.replaceAllScripts([
    {
      id: 't1',
      name: 'damage',
      kind: 'trigger',
      language: 'javascript',
      source: 'writeTerminal("hit")',
      eventName: 'event:damage',
      matchText: '',
      dontRequireMatchText: true,
      enabled: true,
    } as never,
  ]);
  const written: unknown[] = [];
  const off = ListenEvent('shatteredarchive:write-terminal', (payload) => written.push(payload));
  const run = async (squelched: boolean) => {
    DispatchEvent('event:damage', { rawText: LINE, squelched });
    await new Promise((resolve) => setTimeout(resolve, 20));
    return written.splice(0).length;
  };

  expect(await run(false)).toBe(1);
  expect(await run(true)).toBe(0);
  off();
  scripted.clear();
});

describe('a line a plugin reprints in colour', () => {
  const HIT = "Brann's slash \u001b[0;32mhits\u001b[0m you.";
  const rewrite = () => setOmitRules([{ id: 'r', eventName: 'event:damage', omitAll: true }], 'dsl-mud');
  const reprint = () => setPluginOmitRules('test', [{ matchText: 'Brann', replaces: true }]);

  afterEach(() => setOmitRules([], 'dsl-mud'));

  it('carries the number only when a trigger would have rewritten it, and it is not squelched', () => {
    expect(damageSuffix(HIT)).toBe('');
    rewrite();
    reprint();
    expect(damageSuffix(HIT)).toBe(' (10.5)');
    expect(damageSuffix('a red blade draws life from Brann.')).toBe(' (4)');
    expect(damageSuffix('Brann mutters.')).toBe('');
    setPluginOmitRules('test', [{ matchText: 'Brann' }]);
    expect(damageSuffix(HIT)).toBe('');
  });

  it('mutes a trigger that rewrites the line, and not one that only adds its own', async () => {
    const written: unknown[] = [];
    const off = ListenEvent('shatteredarchive:write-terminal', (payload) => written.push(payload));
    for (const [omitFromOutput, expected] of [
      [true, 0],
      [false, 1],
    ] as const) {
      const scripted = new UserScriptRuntime({ sendCommand: jest.fn() });
      scripted.setActiveConnectionId('dsl-mud');
      scripted.replaceAllScripts([
        {
          id: `t-${omitFromOutput}`,
          name: 'damage',
          kind: 'trigger',
          language: 'javascript',
          source: 'writeTerminal("hit")',
          eventName: 'event:damage',
          matchText: '',
          dontRequireMatchText: true,
          omitFromOutput,
          enabled: true,
        } as never,
      ]);
      DispatchEvent('event:damage', { rawText: HIT, squelched: false, replaced: true });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(written.splice(0)).toHaveLength(expected);
      scripted.clear();
    }
    off();
  });

  it.each([
    ['Highlighter', createHighlighterPlugin, { rules: 'Brann|line' }],
    ['Color Kit', createColorKitPlugin, { rules: 'Brann|R' }],
  ])('%s appends the number to its copy', (_name, create, config) => {
    rewrite();
    const writeTerminal = jest.fn();
    const handlers: ((payload: unknown) => void)[] = [];
    const plugin = create();
    const api = {
      writeTerminal,
      damageSuffix,
      log: jest.fn(),
      getConfig: () => config,
      registerOmitRules: jest.fn(),
      registerAction: jest.fn(),
      onEvent: (event: string, handler: (payload: unknown) => void) => {
        if (event === 'shatteredarchive:raw-data') handlers.push(handler);
        return () => undefined;
      },
    } as never;
    const cleanup = plugin.onEnable?.(api);
    handlers.forEach((handler) => handler({ rawText: `${HIT}\r\n` }));
    plugin.onEvent?.(api, { name: 'shatteredarchive:raw-data', payload: { rawText: `${HIT}\r\n` } } as never);
    expect(writeTerminal).toHaveBeenCalledTimes(1);
    expect(writeTerminal.mock.calls[0][0]).toContain(' (10.5)\n');
    cleanup?.();
  });
});
