import type { Direction, MapFile } from '@shatteredarchive/shattered-maps-core';
import { inputLine, loginLine, MemoryWorldIo, viewJsonl } from '../testing/worldFixtures';
import { confirmStep, findLogPath, nextHypothesisStep, startConfirmation, visitConfidence, type HypothesisStep } from './logPath';
import { WorldMemory } from './memory';
import { Replay } from './replay';

const T0 = Date.parse('2026-12-10T22:00:00Z');
const connect = (at: number): string =>
  JSON.stringify({ type: 'game:remote-server:connect', subtype: '', level: 'info', timestamp: new Date(at).toISOString(), payload: { host: 'dsl-mud.org', port: 4000 } });

interface Place {
  title: string;
  gmcp: string[];
  words: string[];
  sector?: string;
}

// The Lesser Impact as the logs of 2026-12-10 show it (public game text only: titles, exits and sectors): the way in from Beneath the Tempest.
const PLACES: Record<string, Place> = {
  tempest: { title: 'Beneath the Tempest', gmcp: ['N', 'E', 'W', 'SW'], words: ['north', 'east', 'west', 'southwest'], sector: 'mountain' },
  skirting: { title: 'Skirting the Devastation', gmcp: ['E', 'N'], words: ['east', 'north'], sector: 'mountain' },
  approaching: { title: 'Approaching the Devastation', gmcp: ['N', 'S'], words: ['north', 'south'], sector: 'desert' },
  ruin: { title: 'Amidst the Ruin', gmcp: ['N', 'E', 'S', 'W'], words: ['north', 'east', 'south', 'west'], sector: 'desert' },
  ruin2: { title: 'Amidst the Ruin', gmcp: ['N', 'W'], words: ['north', 'west'], sector: 'desert' },
  shadow: { title: 'In the Shadow of the Moonshard', gmcp: ['S'], words: ['south'], sector: 'desert' },
};

async function layerOfWalks(walks: { place: string; command?: string }[][]): Promise<MapFile> {
  const io = new MemoryWorldIo();
  const { memory } = await WorldMemory.open({
    io,
    file: '/data/world.json',
    baseline: { minVisits: 5, minDays: 3, minRatio: 0.8, demoteAfterMisses: 3 },
    random: (() => {
      let n = 0;
      return () => ((n += 1) * 0.173) % 1;
    })(),
    deferWrites: true,
  });
  const replay = new Replay({ memory });
  let at = T0;
  for (const walk of walks) {
    at += 10_000;
    const lines = [connect(at), loginLine(at + 1, 'Someone')];
    walk.forEach((s, i) => {
      const p = PLACES[s.place];
      if (s.command !== undefined) lines.push(inputLine(at + 10 + i * 10, s.command));
      lines.push(...viewJsonl(at + 12 + i * 10, { title: p.title, gmcpExits: p.gmcp, exitWords: p.words, sector: p.sector }));
    });
    for (const line of lines) await replay.line(line);
    await replay.drain();
  }
  return memory.candidates();
}

const IN: { place: string; command?: string }[] = [
  { place: 'tempest' },
  { place: 'skirting', command: 'west' },
  { place: 'approaching', command: 'north' },
  { place: 'ruin', command: 'north' },
  { place: 'shadow', command: 'north' },
];

describe('visitConfidence (ED9)', () => {
  it('trusts a room seen once least and a room seen three times fully', () => {
    expect([visitConfidence(1), visitConfidence(2), visitConfidence(3), visitConfidence(9)]).toEqual([0.4, 0.7, 1, 1]);
  });
});

describe('findLogPath: a candidate path from the walked layer of the logs', () => {
  it('finds the way from Beneath the Tempest to In the Shadow of the Moonshard, step by step, with a low confidence for a walk seen once (ED8, ED9)', async () => {
    const layer = await layerOfWalks([IN]);
    const path = findLogPath(layer, 'Beneath the Tempest', 'In the Shadow of the Moonshard');
    expect(path.kind).toBe('found');
    if (path.kind !== 'found') return;
    expect(path.steps.map((s) => [s.dir, s.toTitle])).toEqual([
      ['W', 'Skirting the Devastation'],
      ['N', 'Approaching the Devastation'],
      ['N', 'Amidst the Ruin'],
      ['N', 'In the Shadow of the Moonshard'],
    ]);
    expect(path.steps.every((s) => s.confidence <= 0.4 && s.visits === 1)).toBe(true);
    expect(path.confidence).toBe(Math.min(...path.steps.map((s) => s.confidence)));
    expect(path.targetRooms).toBe(1);
    expect(path.steps[0]).toMatchObject({ fromTitle: 'Beneath the Tempest', repeatedTitle: false });
  });

  it('names the exits the logs never followed, on the rooms of the path: the rooms the logs never showed', async () => {
    const layer = await layerOfWalks([IN]);
    const path = findLogPath(layer, 'Beneath the Tempest', 'In the Shadow of the Moonshard');
    if (path.kind !== 'found') throw new Error('no path');
    const unseen = path.unseen.map((u) => `${u.title}:${u.dir}`);
    // the tempest shows N, E and SW besides the west the walker took; the ruin shows E and W besides the north and the south it came by
    expect(unseen).toEqual(expect.arrayContaining(['Beneath the Tempest:N', 'Beneath the Tempest:E', 'Beneath the Tempest:SW', 'Amidst the Ruin:E', 'Amidst the Ruin:W']));
    expect(unseen).not.toContain('Beneath the Tempest:W');
  });

  it('trusts a room more the more often the logs showed it', async () => {
    const back: { place: string; command?: string }[] = [IN[4], { place: 'ruin', command: 'south' }, { place: 'approaching', command: 'south' }, { place: 'skirting', command: 'south' }, { place: 'tempest', command: 'east' }];
    const layer = await layerOfWalks([IN, back, IN]);
    const path = findLogPath(layer, 'Beneath the Tempest', 'In the Shadow of the Moonshard');
    if (path.kind !== 'found') throw new Error('no path');
    expect(path.steps.map((s) => s.visits)).toEqual([3, 3, 3, 3]);
    expect(path.confidence).toBeGreaterThan(0.4);
  });

  it('flags a title that repeats (a maze) because the log cannot tell those rooms apart', async () => {
    // the walker sees "Amidst the Ruin" twice, in two rooms with different exits: the second is one step east of the first
    const maze: { place: string; command?: string }[] = [IN[0], IN[1], IN[2], IN[3], { place: 'ruin2', command: 'east' }, IN[4]];
    const layer = await layerOfWalks([maze]);
    const path = findLogPath(layer, 'Beneath the Tempest', 'In the Shadow of the Moonshard');
    if (path.kind !== 'found') throw new Error('no path');
    expect(path.steps.some((s) => s.repeatedTitle)).toBe(true);
  });

  it('hands the explorer the places the logs stop short at when they never reached the target', async () => {
    // two sessions that never met: the way in as far as the ruin, and a later one that starts in the ruin (the walker was moved by something the log does not show)
    const layer = await layerOfWalks([IN.slice(0, 3), [{ place: 'ruin' }, { place: 'shadow', command: 'north' }]]);
    const path = findLogPath(layer, 'Beneath the Tempest', 'In the Shadow of the Moonshard');
    expect(path.kind).toBe('partial');
    if (path.kind !== 'partial') return;
    expect(path.targetSeen).toBe(true);
    expect(path.frontier.length).toBeGreaterThan(0);
    expect(path.frontier.length).toBeLessThanOrEqual(5);
    // the logs stop at Approaching the Devastation: neither of its exits was followed (the way back south was never walked either)
    const stop = path.frontier.find((f) => f.title === 'Approaching the Devastation');
    expect(stop?.dirs).toEqual(['N', 'S']);
    expect(stop?.steps.map((s) => s.dir)).toEqual(['W', 'N']);
    // nearest first
    const lengths = path.frontier.map((f) => f.steps.length);
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
  });

  it('says why there is no path (an unknown or an ambiguous anchor), and treats a target no log showed as a frontier to explore', async () => {
    const layer = await layerOfWalks([IN]);
    expect(findLogPath(layer, 'Nowhere', 'Amidst the Ruin')).toEqual({ kind: 'none', reason: 'anchor-unknown' });
    expect(findLogPath(layer, 'Beneath the Tempest', 'Nowhere')).toMatchObject({ kind: 'partial', targetSeen: false });
    const maze: { place: string; command?: string }[] = [IN[0], IN[1], IN[2], IN[3], { place: 'ruin2', command: 'east' }];
    const mazeLayer = await layerOfWalks([maze]);
    expect(findLogPath(mazeLayer, 'Amidst the Ruin', 'Beneath the Tempest')).toEqual({ kind: 'none', reason: 'anchor-ambiguous' });
  });

  it('matches titles ignoring case and spacing', async () => {
    const layer = await layerOfWalks([IN]);
    expect(findLogPath(layer, '  beneath   THE tempest ', 'in the shadow of the moonshard').kind).toBe('found');
  });

  it('does not follow a link the logs disagree about (a conflict)', async () => {
    const layer = await layerOfWalks([IN]);
    const stale = JSON.parse(JSON.stringify(layer)) as MapFile;
    const link = stale.links.find((l) => l.dir === 'N' && l.state !== 'unknown-target' && l.to !== null && stale.continents[0].areas[0].subzones[0].rooms.some((r) => r.id === l.from && r.title === 'Approaching the Devastation'));
    if (!link) throw new Error('fixture');
    link.state = 'conflict';
    expect(findLogPath(stale, 'Beneath the Tempest', 'In the Shadow of the Moonshard').kind).toBe('partial');
  });

  it('picks the nearest of several rooms with the target title and reports how many there are', async () => {
    const layer = await layerOfWalks([IN]);
    const twin = JSON.parse(JSON.stringify(layer)) as MapFile;
    const rooms = twin.continents[0].areas[0].subzones[0].rooms;
    rooms.push({ id: 'far-shadow', title: 'In the Shadow of the Moonshard', exits: {}, sources: [{ kind: 'walked' }] });
    const path = findLogPath(twin, 'Beneath the Tempest', 'In the Shadow of the Moonshard');
    if (path.kind !== 'found') throw new Error('no path');
    expect(path.targetRooms).toBe(2);
    expect(path.steps.at(-1)?.toId).not.toBe('far-shadow');
  });
});

describe('confirming a path by walking it', () => {
  async function pathAndLayer(): Promise<{ layer: MapFile; steps: HypothesisStep[] }> {
    const layer = await layerOfWalks([IN]);
    const path = findLogPath(layer, 'Beneath the Tempest', 'In the Shadow of the Moonshard');
    if (path.kind !== 'found') throw new Error('no path');
    return { layer, steps: path.steps };
  }
  const view = (place: string, extra: Partial<{ exits: Direction[]; exitTitles: Partial<Record<Direction, string>> }> = {}) => ({
    title: PLACES[place].title,
    exits: extra.exits ?? (PLACES[place].gmcp as Direction[]),
    ...(extra.exitTitles ? { exitTitles: extra.exitTitles } : {}),
  });

  it('confirms every step that agrees and arrives at the end', async () => {
    const { layer, steps } = await pathAndLayer();
    let c = startConfirmation(steps);
    const order = ['skirting', 'approaching', 'ruin', 'shadow'];
    for (let i = 0; i < order.length; i += 1) {
      expect(nextHypothesisStep(c)).toEqual({ kind: 'move', dir: steps[i].dir, step: i });
      c = confirmStep(c, layer, i, view(order[i]));
    }
    expect(c.confirmed).toEqual([0, 1, 2, 3]);
    expect(c.findings).toEqual([]);
    expect(nextHypothesisStep(c)).toEqual({ kind: 'arrived' });
  });

  it('records a different title as a finding, and stops following the path there (a conflict, not an error)', async () => {
    const { layer, steps } = await pathAndLayer();
    let c = confirmStep(startConfirmation(steps), layer, 0, view('skirting'));
    c = confirmStep(c, layer, 1, { title: 'A Collapsed Gate', exits: ['N', 'S'] });
    expect(c.findings).toEqual([{ step: 1, roomId: steps[1].toId, differences: [{ kind: 'title', expected: 'Approaching the Devastation', seen: 'A Collapsed Gate' }] }]);
    expect(nextHypothesisStep(c)).toEqual({ kind: 'diverged', finding: c.findings[0] });
  });

  it('records an exit the log showed and the room no longer has, and an exit the log never showed', async () => {
    const { layer, steps } = await pathAndLayer();
    const c = confirmStep(startConfirmation(steps), layer, 0, { title: 'Skirting the Devastation', exits: ['E', 'U'] });
    expect(c.findings[0].differences).toEqual(expect.arrayContaining([{ kind: 'exit-gone', dir: 'N' }, { kind: 'exit-new', dir: 'U' }]));
    expect(c.confirmed).toEqual([]);
  });

  it('records an exit that leads somewhere else by the exit command\'s own words, and accepts one that agrees', async () => {
    const { layer, steps } = await pathAndLayer();
    const agree = confirmStep(startConfirmation(steps), layer, 0, view('skirting', { exitTitles: { N: 'Approaching the Devastation' } }));
    expect(agree.confirmed).toEqual([0]);
    const differ = confirmStep(startConfirmation(steps), layer, 0, view('skirting', { exitTitles: { N: 'The Top of the Tower' } }));
    expect(differ.findings[0].differences).toEqual([{ kind: 'exit-target', dir: 'N', expected: 'Approaching the Devastation', seen: 'The Top of the Tower' }]);
  });

  it('does not change what it was given, ignores a step that is not on the path, and has nothing to walk on an empty path', async () => {
    const { layer, steps } = await pathAndLayer();
    const start = startConfirmation(steps);
    confirmStep(start, layer, 0, view('skirting'));
    expect(start).toEqual({ path: steps, confirmed: [], findings: [] });
    expect(confirmStep(start, layer, 99, view('skirting'))).toBe(start);
    expect(nextHypothesisStep(startConfirmation([]))).toEqual({ kind: 'arrived' });
  });
});

describe('a hand-built layer: rooms with no baseline, a link into a room the layer lacks, an exit nobody followed', () => {
  type LayerRoom = MapFile['continents'][number]['areas'][number]['subzones'][number]['rooms'][number];
  const room = (id: string, title: string): LayerRoom => ({ id, title, exits: {}, sources: [{ kind: 'walked' }] });
  const link = (id: string, from: string, dir: Direction, to: string | null, state: 'candidate' | 'unknown-target' = 'candidate'): MapFile['links'][number] => ({
    id, from, dir, to, state, confidence: to === null ? 0 : 0.6, offPage: false, traversals: 1, reverse: false,
  });
  const layer: MapFile = {
    version: 1,
    continents: [{ id: 'c', name: 'c', areas: [{ id: 'a', name: 'a', placement: null, subzones: [{ id: 's', name: 's', kind: 'consistent', rooms: [room('r1', 'Start'), room('r2', 'Goal')] }] }] }],
    links: [link('l1', 'r1', 'N', 'r2'), link('l2', 'r1', 'E', 'ghost'), link('l3', 'r1', 'S', null, 'unknown-target'), link('l4', 'r2', 'W', 'r1')],
  };

  it('treats a room with no baseline as seen once, and still finds the way', () => {
    const path = findLogPath(layer, 'Start', 'Goal');
    expect(path).toMatchObject({ kind: 'found', steps: [{ dir: 'N', toTitle: 'Goal', visits: 1, confidence: 0.4 }], unseen: [{ roomId: 'r1', dir: 'S' }] });
  });

  it('has nothing to say about a room the layer lacks, nor about an exit nobody followed, when confirming', () => {
    const found = findLogPath(layer, 'Start', 'Goal');
    if (found.kind !== 'found') throw new Error('no path');
    const ghostStep: HypothesisStep = { ...found.steps[0], toId: 'ghost', toTitle: 'Somewhere' };
    expect(confirmStep(startConfirmation([ghostStep]), layer, 0, { title: 'Somewhere', exits: ['N'] }).confirmed).toEqual([0]);
    // the exit command names a place for an exit the log never followed (S) and for one that the layer follows into a room it lacks (E): nothing to compare with
    const start = confirmStep(startConfirmation([{ ...found.steps[0], toId: 'r1', toTitle: 'Start' }]), layer, 0, { title: 'Start', exits: ['N', 'E', 'S'], exitTitles: { S: 'Elsewhere', E: 'Anywhere' } });
    expect(start.confirmed).toEqual([0]);
  });
});
