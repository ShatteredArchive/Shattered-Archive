// A port with a known arrival room is walked by the map; without one, or when the map cannot set out, the home's path is sent as before. The route is a
// fake bridge; what is asserted is what the engine sends to the game and what it asks of the route.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { setQuestWalkProvider, type QuestWalk } from '../questWalk';
import { QUEST_AREAS } from './questAreas';
import { createQuestBotPlugin } from './questEngineTestKit';
import { HOME_PATHS } from './questHomes';
import { PORT_ARRIVALS } from './questPorts';

const [AREA, DATA] = Object.entries(QUEST_AREAS).find(([, a]) => a.start_point === 'icewall_port')!;
const ROOM = Object.keys(DATA.walk_paths)[0];
const title = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());
const ASK = [
  'You ask The Royal Taskmaster of Verminasia for a quest.',
  "The Royal Taskmaster of Verminasia says 'Vile thieves have stolen a royal signet ring from the royal treasury!'",
  `The Royal Taskmaster of Verminasia says 'Look in the general vicinity of ${title(AREA)} for ${title(ROOM)}!'`,
  'Normal Find - 100 to 150 QP and gold.',
  'May the gods go with you!',
];
const PATH = HOME_PATHS.wargar.icewall_port;

interface Options {
  found?: boolean;
  starts?: boolean;
  here?: string | null;
  noRoute?: boolean;
}

async function accepted({ found = true, starts = true, here = null, noRoute = false }: Options = {}, config: Record<string, unknown> = {}) {
  (window as unknown as { __SA_RUNTIME__: unknown }).__SA_RUNTIME__ = {
    runtime: { getAllScripts: () => [], upsertScript: jest.fn(), cancelDoAfterTimers: jest.fn() },
  };
  const listeners = new Set<() => void>();
  let walk = { walking: false, arrived: false, notice: null as string | null, blocked: starts ? null : 'there is no way' };
  const places: [string, string][] = [];
  const stop = jest.fn();
  setQuestWalkProvider(
    () =>
      ({
        guideOn: () => false,
        goToPlace: (area: string, room: string) => {
          places.push([area, room]);
          return Promise.resolve(found);
        },
        destination: () => ({ roomIds: ['landing'], label: 'Landing', source: 'quest' }),
        here: () => here,
        start: () => {
          if (starts) walk = { ...walk, walking: true };
          return starts;
        },
        stop,
        state: () => walk,
        subscribe: (l: () => void) => {
          listeners.add(l);
          return () => void listeners.delete(l);
        },
      }) as unknown as QuestWalk,
  );
  if (noRoute) setQuestWalkProvider(null);
  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = { ...plugin.configSchema!.defaults, questDifficulty: 'normal', homeLocation: 'wargar', ...config };
  const sendCommand = jest.fn();
  const writeTerminal = jest.fn();
  const api = { getConfig: () => cfg, updateConfig: jest.fn(), sendCommand, writeTerminal, log: jest.fn(), onEvent: () => () => {} } as unknown as PluginRuntimeApi;
  plugin.onAlias!(api, 'pq start');
  for (const line of ASK) plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText: `${line}\r\n` } });
  const flush = async () => {
    for (let i = 0; i < 4; i++) {
      jest.advanceTimersByTime(5000);
      await Promise.resolve();
    }
  };
  await flush();
  return {
    places,
    stop,
    flush,
    alias: (cmd: string) => plugin.onAlias!(api, cmd),
    end: (arrived: boolean, notice: string | null = null) => {
      walk = { ...walk, walking: false, arrived, notice };
      listeners.forEach((l) => l());
    },
    sent: () => sendCommand.mock.calls.map((c) => String(c[0])),
    said: () => writeTerminal.mock.calls.map((c) => String(c[0]).replace(/\{[A-Za-z]/g, '')).join('\n'),
  };
}

/** Whether `steps` were sent one after the other. */
const inOrder = (sent: string[], steps: string[]) => sent.join('|').includes(steps.join('|'));
const enters = (sent: string[]) => sent.filter((c) => c.startsWith('enter '));

beforeEach(() => {
  jest.useFakeTimers();
  resetEmergencyStopForTests();
  PORT_ARRIVALS.icewall_port = { area: 'Icewall', room: 'Landing' };
});
afterEach(() => {
  delete PORT_ARRIVALS.icewall_port;
  jest.useRealTimers();
  setQuestWalkProvider(null);
  delete (window as unknown as { __SA_RUNTIME__?: unknown }).__SA_RUNTIME__;
});

describe('quest ports by the map', () => {
  it('walks to the arrival room, then goes into the area without the hand-written path', async () => {
    const bot = await accepted();
    expect(bot.places).toEqual([['Icewall', 'Landing']]);
    expect(enters(bot.sent())).toEqual([]);
    bot.end(true);
    expect(enters(bot.sent())).toEqual(enters(DATA.start_to_area));
    expect(bot.sent()).toContain('get all.ring');
  });

  it('combs at once when the bot already stands in the arrival room', async () => {
    const bot = await accepted({ here: 'landing' });
    expect(enters(bot.sent())).toEqual(enters(DATA.start_to_area));
    expect(bot.sent()).toContain('get all.ring');
  });

  it.each([
    ['the map has no such room', { found: false }],
    ['there is no way there', { starts: false }],
  ])('sends the home path when %s, before anything moved', async (_name, options) => {
    const bot = await accepted(options);
    expect(inOrder(bot.sent(), [...PATH, ...DATA.start_to_area])).toBe(true);
    expect(bot.said()).toContain('using the home path');
  });

  it('gives the quest up, without the home path, when the walk breaks off', async () => {
    const bot = await accepted();
    bot.end(false, 'a closed door');
    await bot.flush();
    expect(bot.said()).toContain('a closed door');
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).not.toContain('get all.ring');
    expect(enters(bot.sent())).not.toContain('enter ice');
  });

  it('leaves the walk and combs nothing once the bot is stopped', async () => {
    const bot = await accepted();
    bot.alias('pq stop');
    bot.end(true);
    expect(bot.stop).toHaveBeenCalled();
    expect(bot.sent()).not.toContain('get all.ring');
  });

  it('keeps the path the player wrote for this port', async () => {
    const bot = await accepted({}, { routeOverrides: JSON.stringify({ 'wargar:icewall_port': ['n', 'enter own'] }) });
    expect(bot.places).toEqual([]);
    expect(bot.sent()).toContain('enter own');
  });

  it('sends the home path when there is no route to ask', async () => {
    const bot = await accepted({ noRoute: true });
    expect(inOrder(bot.sent(), [...PATH, ...DATA.start_to_area])).toBe(true);
  });

  it('sends the home path for a port with no arrival room', async () => {
    delete PORT_ARRIVALS.icewall_port;
    const bot = await accepted();
    expect(bot.places).toEqual([]);
    expect(inOrder(bot.sent(), [...PATH, ...DATA.start_to_area])).toBe(true);
  });
});
