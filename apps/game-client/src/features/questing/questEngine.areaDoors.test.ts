// Doors on the Gahboom Hill walks. Evidence (Docker game-server logs, 2026-11 .. 2026-12-06): the bot's own walk on 2026-11-18 stopped at
// "The door is closed." on the first north step out of "An Unlevel Path around a Fence"; inside Fling-fall Cavern the door bounces are on
// "A Chainlink Platform" (east), "A Stone Slab Platform" (north) and, in the corridor maze, south. Every door is sometimes open and
// sometimes shut, so each walk sends `open <dir>` first (an `open` on an open or missing door does no harm).
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { createQuestBotPlugin } from './questEngineTestKit';

function routeOf(id: string): string[] {
  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = { ...plugin.configSchema!.defaults, homeLocation: 'shadow' };
  const writeTerminal = jest.fn();
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn(),
    sendCommand: jest.fn(),
    writeTerminal,
    log: jest.fn(),
    onEvent: () => () => {},
  } as unknown as PluginRuntimeApi;
  plugin.onAlias!(api, `pq route show ${id}`);
  const text = writeTerminal.mock.calls.map((c) => String(c[0]).replace(/\{[A-Za-z]/g, '')).join('\n');
  const line = text.split('\n').find((l) => l.includes(`${id}: `));
  if (!line) throw new Error(`no output for ${id}: ${text}`);
  return line
    .slice(line.indexOf(`${id}: `) + id.length + 2)
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The step that follows each `open <dir>` must be that same direction: an open that guards nothing is a typo. */
function opensGuardTheirStep(cmds: string[]): boolean {
  return cmds.every((c, i) => !c.startsWith('open ') || cmds[i + 1] === c.slice(5));
}

describe('Gahboom Hill walks open the doors the logs show', () => {
  it('the walk in opens the door north of "An Unlevel Path around a Fence" (the 16th move) and the closing run of norths', () => {
    const cmds = routeOf('area:gahboom hill:start');
    const moves = cmds.filter((c) => c !== 'wear bees' && !c.startsWith('open '));
    expect(moves.slice(0, 16).join(' ')).toBe('s s s e s s w w s s s s e s e n'); // the logged walk up to the door
    expect(cmds.slice(cmds.indexOf('e', 14), cmds.indexOf('e', 14) + 3)).toEqual(['e', 'open n', 'n']);
    expect(cmds.slice(-14, -1)).toEqual([
      'e',
      ...['open n', 'n', 'open n', 'n', 'open n', 'n', 'open n', 'n', 'open n', 'n', 'open n', 'n'],
    ]);
    expect(cmds.at(-1)).toBe('d');
    expect(opensGuardTheirStep(cmds)).toBe(true);
  });

  it('philosophy guild and the long bare hallway open the Chainlink Platform door east before walking east', () => {
    expect(routeOf('area:gahboom hill:room:philosophy guild').slice(0, 3)).toEqual(['open e', 'e', 'e']);
    expect(routeOf('area:gahboom hill:room:a long bare hallway')).toEqual(['open e', 'e', 'e', 'e', 'e', 'e']);
  });

  it('the hot corridor opens the Stone Slab Platform door north, and a door south before each south step', () => {
    const cmds = routeOf('area:gahboom hill:room:an uneven, hot corridor');
    expect(cmds.slice(0, 4)).toEqual(['d', 'open n', 'n', 'n']);
    expect(cmds.filter((c) => c === 's')).toHaveLength(2);
    expect(cmds.filter((c) => c === 'open s')).toHaveLength(2);
    expect(opensGuardTheirStep(cmds)).toBe(true);
  });

  it('the room of mirrors opens every cardinal step and keeps the diagonals as they were', () => {
    const cmds = routeOf('area:gahboom hill:room:a room of mirrors');
    expect(cmds.filter((c) => !c.startsWith('open ')).join(' ')).toBe('w w w nw s nw e sw ne n');
    expect(cmds.filter((c) => c.startsWith('open '))).toEqual([
      'open w',
      'open w',
      'open w',
      'open s',
      'open e',
      'open n',
    ]);
    expect(opensGuardTheirStep(cmds)).toBe(true);
  });

  it('a walk that crosses no known door is untouched (the slab platform is one step down)', () => {
    expect(routeOf('area:gahboom hill:room:a stone slab platform in fling-fall cavern')).toEqual(['d']);
  });
});
