import { buildIndex } from '../hierarchy.js';
import { cloneJson, type Direction, type MapFile } from '../schema.js';
import { sampleMap } from '../testing/fixtures.js';
import { areaKnown, assessNewArea } from './areaEvidence.js';
import { classifyView, CONFIDENCE, frontierExits, titleIndex, type Finding } from './classify.js';

const index = () => buildIndex(sampleMap());
const view = (title: string, exits: Direction[]) => ({ title, exits });

describe('classifyView', () => {
  it('knows a room reached by a link whose target has the title shown (reason link)', () => {
    const f = classifyView({ index: index(), view: view('Mill Road', ['W', 'S']), arrivedBy: { from: 'r1', dir: 'E' } });
    expect(f).toEqual({ kind: 'known', roomId: 'r2', areaId: 'town', confidence: CONFIDENCE.link, reason: 'link' });
  });

  it('reports a new exit when a known room shows exits the map does not have', () => {
    const f = classifyView({ index: index(), view: view('Mill Road', ['W', 'S', 'N']), arrivedBy: { from: 'r1', dir: 'E' } });
    expect(f).toEqual({ kind: 'new-exit', roomId: 'r2', areaId: 'town', dirs: ['N'], confidence: CONFIDENCE.link, reason: 'link' });
  });

  it('matches by a unique title when no exit was taken, at the lower confidence', () => {
    const f = classifyView({ index: index(), view: view('Old Well', ['D']) });
    expect(f).toMatchObject({ kind: 'known', roomId: 'r3', reason: 'title', confidence: CONFIDENCE.uniqueTitle });
  });

  it('never guesses when a title repeats in the map (ED3)', () => {
    const f = classifyView({ index: index(), view: view('Mill Road', ['W', 'S']) });
    expect(f).toEqual({ kind: 'ambiguous', candidates: ['r2', 'r6'], confidence: 0 });
  });

  it('does not call a known title with exits that do not nest a new area', () => {
    const f = classifyView({ index: index(), view: view('Gate', ['N', 'W']) });
    expect(f).toEqual({ kind: 'ambiguous', candidates: ['r4'], confidence: 0 });
  });

  it('flags a changed link: the exit leads to a room with another title', () => {
    const f = classifyView({ index: index(), view: view('Dusty Hall', ['N']), arrivedBy: { from: 'r1', dir: 'S' } });
    expect(f).toEqual({ kind: 'mismatch', roomId: 'r3', shownTitle: 'Dusty Hall', expectedTitle: 'Old Well', confidence: CONFIDENCE.link });
  });

  it('is the edge of the map when the exit taken had no target and nothing has the title', () => {
    const f = classifyView({ index: index(), view: view('Beyond the Gate', ['S']), arrivedBy: { from: 'r1', dir: 'N' } });
    expect(f).toEqual({ kind: 'edge', from: 'r1', dir: 'N', areaId: 'town', confidence: CONFIDENCE.edge });
  });

  it('is also the edge when the exit taken was not declared at all', () => {
    const f = classifyView({ index: index(), view: view('Strange Place', ['W']), arrivedBy: { from: 'r3', dir: 'E' } });
    expect(f).toMatchObject({ kind: 'edge', from: 'r3', dir: 'E', areaId: 'town' });
  });

  it('is unknown, at low confidence, when nothing has the title and there is no room to anchor it', () => {
    const f = classifyView({ index: index(), view: view('Before the Moonshard', ['S', 'W']) });
    expect(f).toEqual({ kind: 'unknown', confidence: CONFIDENCE.unknown });
  });

  it('is unknown when the room left is not in the map (a lost position)', () => {
    const f = classifyView({ index: index(), view: view('Nowhere', ['N']), arrivedBy: { from: 'gone', dir: 'N' } });
    expect(f.kind).toBe('unknown');
  });

  it('gives no finding for a view whose title could not be read (ED13)', () => {
    expect(classifyView({ index: index(), view: view('   ', ['N']) })).toEqual({ kind: 'dark', confidence: 0 });
  });

  it('does not trust a link in conflict and falls back to the title', () => {
    const map: MapFile = cloneJson(sampleMap());
    const l = map.links.find((x) => x.id === 'l-r1-s');
    if (!l) throw new Error('fixture');
    l.state = 'conflict';
    const f = classifyView({ index: buildIndex(map), view: view('Old Well', ['D']), arrivedBy: { from: 'r1', dir: 'S' } });
    expect(f).toMatchObject({ kind: 'known', roomId: 'r3', reason: 'title' });
  });

  it('follows a merged-away room to the live one and ignores the alias as a title match', () => {
    const map: MapFile = cloneJson(sampleMap());
    const rooms = map.continents[0].areas[0].subzones[0].rooms;
    rooms.push({ id: 'r9', title: 'Old Well', exits: {}, sources: [{ kind: 'walked' }], aliasOf: 'r3' });
    const l = map.links.find((x) => x.id === 'l-r1-s');
    if (!l) throw new Error('fixture');
    l.to = 'r9';
    const idx = buildIndex(map);
    expect(classifyView({ index: idx, view: view('Old Well', ['D']), arrivedBy: { from: 'r1', dir: 'S' } })).toMatchObject({ kind: 'known', roomId: 'r3' });
    expect(titleIndex(idx).get('old well')?.map((x) => x.room.id)).toEqual(['r3']);
  });

  it('knows a room by an older title, by the link and by the title, and offers it once under that title', () => {
    const map: MapFile = cloneJson(sampleMap());
    const well = map.continents[0].areas[0].subzones[0].rooms.find((r) => r.id === 'r3');
    if (!well) throw new Error('fixture');
    well.title = 'Deep Well';
    well.altTitles = ['Old Well'];
    const idx = buildIndex(map);
    expect(classifyView({ index: idx, view: view('Old Well', ['D']), arrivedBy: { from: 'r1', dir: 'S' } })).toMatchObject({ kind: 'known', roomId: 'r3', reason: 'link' });
    expect(classifyView({ index: idx, view: view('old well', ['D']) })).toMatchObject({ kind: 'known', roomId: 'r3', reason: 'title' });
    expect(classifyView({ index: idx, view: view('Deep Well', ['D']) })).toMatchObject({ kind: 'known', roomId: 'r3' });
    expect(titleIndex(idx).get('old well')?.map((x) => x.room.id)).toEqual(['r3']);
    expect(titleIndex(idx).get('deep well')?.map((x) => x.room.id)).toEqual(['r3']);
  });

  it('gives the same answer with a prepared title index', () => {
    const idx = index();
    const input = { index: idx, view: view('Old Well', ['D']) };
    expect(classifyView(input, titleIndex(idx))).toEqual(classifyView(input));
  });
});

describe('frontierExits', () => {
  it('lists the exits the map cannot resolve: a link with no target and an exit with no slot', () => {
    const out = frontierExits(index(), 'r1', ['N', 'E', 'S', 'W']);
    expect(out.sort()).toEqual(['N', 'W']);
  });

  it('is empty for a room that is not in the map and for exits that are not shown', () => {
    expect(frontierExits(index(), 'nope', ['N'])).toEqual([]);
    expect(frontierExits(index(), 'r1', ['E'])).toEqual([]);
  });
});

describe('assessNewArea', () => {
  const edge: Finding = { kind: 'edge', from: 'r1', dir: 'N', areaId: 'town', confidence: CONFIDENCE.edge };
  const unknown: Finding = { kind: 'unknown', confidence: CONFIDENCE.unknown };
  const known: Finding = { kind: 'known', roomId: 'r1', areaId: 'town', confidence: 0.9, reason: 'link' };
  const dark: Finding = { kind: 'dark', confidence: 0 };

  it('one edge alone is not a new area', () => {
    const a = assessNewArea([known, edge]);
    expect(a).toMatchObject({ likelyNewArea: false, run: 1, questAreaUnmapped: null });
  });

  it('two in a row are, and a dark view in between does not break the run', () => {
    const a = assessNewArea([known, edge, dark, unknown]);
    expect(a.likelyNewArea).toBe(true);
    expect(a.run).toBe(2);
    expect(a.reasons[0]).toMatch(/2 views in a row/);
  });

  it('a known room ends the run', () => {
    expect(assessNewArea([edge, edge, known]).run).toBe(0);
    expect(assessNewArea([])).toMatchObject({ likelyNewArea: false, confidence: 0, run: 0 });
  });

  it('one edge next to a quest area the map does not have is enough, with a higher confidence', () => {
    const quiet = assessNewArea([edge], { index: index(), questArea: 'Area town' });
    expect(quiet).toMatchObject({ likelyNewArea: false, questAreaUnmapped: false });
    const loud = assessNewArea([edge], { index: index(), questArea: 'The Lesser Impact' });
    expect(loud.likelyNewArea).toBe(true);
    expect(loud.questAreaUnmapped).toBe(true);
    expect(loud.confidence).toBeGreaterThan(assessNewArea([edge]).confidence);
    expect(loud.reasons.join(' ')).toMatch(/Lesser Impact/);
  });

  it('honours minRun and caps the confidence', () => {
    expect(assessNewArea([edge, edge], { minRun: 3 }).likelyNewArea).toBe(false);
    const many = assessNewArea(Array.from({ length: 20 }, () => edge), { index: index(), questArea: 'The Lesser Impact' });
    expect(many.confidence).toBe(0.95);
  });

  it('knows an area by name, ignoring case and spacing', () => {
    expect(areaKnown(index(), '  AREA   town ')).toBe(true);
    expect(areaKnown(index(), 'The Lesser Impact')).toBe(false);
  });
});
