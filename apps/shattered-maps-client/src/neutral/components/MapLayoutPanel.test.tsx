import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { makeMapLayoutText, parseMapLayout, type MapFile, type Room } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap } from '../../testing/neutralFixtures';
import NeutralApp from '../NeutralApp';
import { emptySnapshot } from '../arrange';
import { emptyLog } from '../review';
import { initialState, neutralReducer, type NeutralAction, type NeutralState } from '../store';

/** The map layout panel inside the whole Mapper: export what was moved, read a file back, apply it on the curator's word. */

const META = { at: '2026-12-24' };
const today = new Date().toISOString().slice(0, 10);
const roomsOf = (map: MapFile): Room[] => map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));
const at = (map: MapFile, id: string) => roomsOf(map).find((r) => r.id === id)?.coords;
const textFile = (name: string, text: string) => ({ name, arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer });
const panel = () => screen.getByRole('region', { name: 'Map layout' });
const show = (state: NeutralState) => render(<NeutralApp initial={state} />);
const load = (name: string, text: string) => fireEvent.change(screen.getByLabelText('Load a map layout file'), { target: { files: [textFile(name, text)] } });
const read = (blob: Blob): Promise<string> => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.readAsText(blob); });

/** The fixture with Gate pulled to (6,6), the area North Farm put at (4,4) and Harbor's Quay moved by hand (all as the curator would). */
const arrange = (...actions: NeutralAction[]): NeutralState =>
  [{ type: 'open-audited', map: candidatesMap() } as NeutralAction, ...actions].reduce(neutralReducer, initialState());
const moved = (): NeutralState =>
  arrange(
    { type: 'arrange-move', target: { level: 'room', id: 'r-gate' }, x: 6, y: 6, meta: META },
    { type: 'arrange-move', target: { level: 'area', id: 'a-farm' }, x: 4, y: 4, meta: META },
  );

const blobs: Blob[] = [];
const names: string[] = [];
beforeEach(() => {
  localStorage.clear();
  blobs.length = 0;
  names.length = 0;
  Object.assign(URL, {
    createObjectURL: jest.fn((b: Blob) => {
      blobs.push(b);
      return 'blob:test';
    }),
    revokeObjectURL: jest.fn(),
  });
  jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download);
  });
});
afterEach(() => jest.restoreAllMocks());

describe('exporting the map layout', () => {
  it('says there is nothing to export when nothing was moved, and writes no file', () => {
    show(arrange());
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export map layout' }));
    expect(within(panel()).getByRole('status').textContent).toBe('Nothing to export: nothing has been moved from the seed.');
    expect(names).toEqual([]);
  });

  it('downloads what was moved, by id, as the format the core writes: the seed is the baseline, the world is the one chosen', async () => {
    show(moved());
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export map layout' }));
    expect(names).toEqual([`map-layout-dsl-${today}.json`]);
    const text = await read(blobs[0]);
    const parsed = parseMapLayout(text);
    expect(parsed.ok).toBe(true);
    expect(parsed.ok && parsed.layout).toEqual({
      world: 'dsl',
      continents: [],
      areas: [{ id: 'a-farm', x: 4, y: 4, w: 2, h: 1 }],
      subzones: [],
      rooms: [{ id: 'r-gate', x: 6, y: 6 }],
    });
    expect(text).toBe(makeMapLayoutText((parsed.ok && parsed.layout) as never)); // the writer's own text, byte for byte
    expect(within(panel()).getByRole('status').textContent).toBe('Exported 1 area, 1 room for the dsl world.');

    fireEvent.change(within(panel()).getByLabelText('The layout is for the world'), { target: { value: 'sandbox' } });
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export map layout' }));
    expect(names[1]).toBe(`map-layout-sandbox-${today}.json`);
    expect(JSON.parse(await read(blobs[1])).world).toBe('sandbox');
  });

  it('counts what it had to round and what a layout cannot hold', async () => {
    const seed = candidatesMap();
    const edited = candidatesMap();
    edited.continents[0].areas[0].placement = null; // a placement taken away: the file cannot say that
    (roomsOf(edited).find((r) => r.id === 'r-barn') as Room).coords = { x: 3.612, y: 0, z: 0 };
    const arranged = {
      ...emptySnapshot(),
      areas: { 'a-farm': seed.continents[0].areas[0].placement },
      rooms: { 'r-barn': { x: 1, y: 0, z: 0 } },
    };
    show(initialState(edited, emptyLog(), arranged));
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export map layout' }));
    expect(within(panel()).getByRole('status').textContent).toBe('Exported 1 room for the dsl world, 1 rounded to two decimals, 1 difference a layout cannot hold left out.');
    expect(JSON.parse(await read(blobs[0])).rooms).toEqual([{ id: 'r-barn', x: 3.61, y: 0 }]);
  });

  it('says that differences the file cannot hold are the only ones, when that is all there is', () => {
    const seed = candidatesMap();
    const edited = candidatesMap();
    edited.continents[0].areas[0].placement = null;
    show(initialState(edited, emptyLog(), { ...emptySnapshot(), areas: { 'a-farm': seed.continents[0].areas[0].placement } }));
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export map layout' }));
    expect(within(panel()).getByRole('status').textContent).toBe('Nothing to export: nothing has been moved from the seed (1 difference a layout cannot hold).');
  });

  it('is only offered on the audited map', () => {
    show(neutralReducer(initialState(), { type: 'open-candidates', map: candidatesMap(), name: 'c.json' }));
    expect(within(panel()).getByText('Show the audited map to export or import a map layout.')).toBeTruthy();
    expect(within(panel()).queryByRole('button', { name: 'Export map layout' })).toBeNull();
    expect(screen.queryByLabelText('Load a map layout file')).toBeNull();
  });
});

describe('importing a map layout file', () => {
  const exported = async (): Promise<string> => {
    const { unmount } = show(moved());
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export map layout' }));
    const text = await read(blobs[0]);
    unmount();
    return text;
  };

  it('shows what the file would do before anything changes, applies it on the curator\'s word, and applying it twice moves nothing', async () => {
    const text = await exported();
    show(arrange());
    load('mine.json', text);
    const report = await within(panel()).findByRole('status');
    expect(report.textContent).toContain('mine.json is a layout for the dsl world: 1 area, 1 room. 2 entries would move, 0 are already there.');
    expect(at(neutralReducer(initialState(), { type: 'open-audited', map: candidatesMap() }).audited, 'r-gate')).toEqual({ x: 0, y: 0, z: 0 });
    fireEvent.click(within(panel()).getByRole('button', { name: 'Apply to the audited map' }));
    expect(screen.getByRole('status', { name: '' }).textContent).toContain('Placed 1 area and 1 room from mine.json.');
    // the picture and the saved file now hold the moved positions
    await waitFor(() => expect(JSON.parse(localStorage.getItem('shatteredmaps.audited') as string).continents[0].areas[0].placement).toMatchObject({ x: 4, y: 4 }));
    expect(at(JSON.parse(localStorage.getItem('shatteredmaps.audited') as string), 'r-gate')).toEqual({ x: 6, y: 6, z: 0 });
    // again: everything already stands there
    load('mine.json', text);
    const again = await within(panel()).findByRole('status');
    expect(again.textContent).toContain('0 entries would move, 2 are already there.');
    expect((within(panel()).getByRole('button', { name: 'Apply to the audited map' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('Cancel drops the file', async () => {
    const text = await exported();
    show(arrange());
    load('mine.json', text);
    await within(panel()).findByRole('status');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Cancel' }));
    expect(within(panel()).queryByRole('button', { name: 'Apply to the audited map' })).toBeNull();
  });

  it('refuses a file that is not a map layout, and says why', async () => {
    show(arrange());
    load('x.json', '{ nope');
    expect((await within(panel()).findByRole('alert')).textContent).toBe('x.json: the file is not valid JSON');
    load('y.json', JSON.stringify({ format: 'something-else', version: 1 }));
    await waitFor(() => expect(within(panel()).getByRole('alert').textContent).toMatch(/^y\.json: /));
    expect(within(panel()).queryByRole('button', { name: 'Apply to the audited map' })).toBeNull();
  });

  it('refuses a file that names an id the map does not have, offering nothing to apply, and lists the reasons (five, then a count)', async () => {
    show(arrange());
    const rooms = Array.from({ length: 7 }, (_, i) => ({ id: `nowhere${i}`, x: i, y: 0 }));
    load('ghost.json', JSON.stringify({ format: 'shattered-map-layout', version: 1, world: 'dsl', rooms }));
    const alert = await within(panel()).findByRole('alert');
    expect(within(alert).getAllByRole('listitem')).toHaveLength(6);
    expect(within(alert).getAllByRole('listitem')[0].textContent).toContain('ghost.json: ');
    expect(within(alert).getAllByRole('listitem')[0].textContent).toContain('nowhere0');
    expect(within(alert).getAllByRole('listitem')[5].textContent).toBe('and 2 more');
    expect(within(panel()).queryByRole('button', { name: 'Apply to the audited map' })).toBeNull();
  });

  it('warns about cells that would hold two rooms, and says "1 is already there" for a single one', async () => {
    show(arrange());
    const layout = { format: 'shattered-map-layout', version: 1, world: 'sandbox', rooms: [{ id: 'r-gate', x: 1, y: 0 }, { id: 'r-well', x: 1, y: 1 }] };
    load('clash.json', JSON.stringify(layout));
    const report = await within(panel()).findByRole('status');
    expect(report.textContent).toContain('a layout for the sandbox world: 2 rooms. 1 entry would move, 1 is already there.');
    expect(report.textContent).toContain('1 cell would hold more than one room on a floor (the seed has some of its own).');
  });

  it('shows a header-only file as naming nothing, with nothing to apply', async () => {
    show(arrange());
    load('empty.json', JSON.stringify({ format: 'shattered-map-layout', version: 1, world: 'dsl' }));
    const report = await within(panel()).findByRole('status');
    expect(report.textContent).toContain('a layout for the dsl world: nothing. 0 entries would move, 0 are already there.');
    expect((within(panel()).getByRole('button', { name: 'Apply to the audited map' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('says so when the file cannot be read, with the reason or a plain sentence', async () => {
    show(arrange());
    fireEvent.change(screen.getByLabelText('Load a map layout file'), { target: { files: [{ name: 'bad.json', arrayBuffer: async () => { throw new Error('disk gone'); } }] } });
    expect((await within(panel()).findByRole('alert')).textContent).toBe('bad.json: disk gone');
    fireEvent.change(screen.getByLabelText('Load a map layout file'), { target: { files: [{ name: 'worse.json', arrayBuffer: async () => { throw 'nope'; } }] } });
    await waitFor(() => expect(within(panel()).getByRole('alert').textContent).toBe('worse.json: the file could not be read'));
  });

  it('does nothing when the file dialog is closed with no file', () => {
    show(arrange());
    fireEvent.change(screen.getByLabelText('Load a map layout file'), { target: { files: [] } });
    expect(within(panel()).queryByRole('alert')).toBeNull();
    expect(within(panel()).queryByRole('status')).toBeNull();
  });
});

describe('a map layout import and the Builder import, side by side', () => {
  it('a room the Builder file placed appears in the next export', async () => {
    const map = candidatesMap();
    (roomsOf(map).find((r) => r.id === 'r-barn') as Room).vnum = 101;
    const state = [
      { type: 'open-audited', map } as NeutralAction,
      { type: 'apply-layout', layout: { area: 'tiny.are', positions: { 101: { x: 9, y: 9 } } }, fileName: 'a.layout.json', meta: META } as NeutralAction,
    ].reduce(neutralReducer, initialState());
    show(state);
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export map layout' }));
    expect(JSON.parse(await read(blobs[0])).rooms).toEqual([{ id: 'r-barn', x: 9, y: 9 }]);
  });
});

describe('exporting every kind, and the plural of what a layout cannot hold', () => {
  it('names continents, areas, subzones and rooms, each kind only when there is one', async () => {
    const two = candidatesMap();
    two.continents[0].placement = { x: 0, y: 0, w: 4, h: 3 };
    const start = [{ type: 'open-audited', map: two } as NeutralAction].reduce(neutralReducer, initialState());
    const state = [
      { type: 'arrange-move', target: { level: 'continent', id: 'c-green' }, x: 5, y: 5, meta: META } as NeutralAction,
      { type: 'arrange-move', target: { level: 'subzone', id: 's-cellar' }, x: 6, y: 6, meta: META } as NeutralAction,
    ].reduce(neutralReducer, start);
    show(state);
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export map layout' }));
    expect(within(panel()).getByRole('status').textContent).toBe('Exported 1 continent, 1 room for the dsl world.');
    const layout = JSON.parse(await read(blobs[0]));
    expect(layout.continents).toEqual([{ id: 'c-green', x: 5, y: 5, w: 4, h: 3 }]);
    expect(layout.rooms).toEqual([{ id: 'r-cellar', x: 6, y: 6 }]);
  });

  it('counts two differences a layout cannot hold, with the plural', () => {
    const seed = candidatesMap();
    const edited = candidatesMap();
    edited.continents[0].areas[0].placement = null;
    edited.continents[0].areas[1].placement = null;
    const arranged = { ...emptySnapshot(), areas: { 'a-farm': seed.continents[0].areas[0].placement, 'a-harbor': { x: 4, y: 4 } } };
    show(initialState(edited, emptyLog(), arranged));
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export map layout' }));
    expect(within(panel()).getByRole('status').textContent).toBe('Nothing to export: nothing has been moved from the seed (2 differences a layout cannot hold).');
  });

  it('says "differences ... left out" in the plural next to a real export', async () => {
    const seed = candidatesMap();
    const edited = candidatesMap();
    edited.continents[0].areas[0].placement = null;
    edited.continents[0].areas[1].placement = null;
    (roomsOf(edited).find((r) => r.id === 'r-barn') as Room).coords = { x: 5, y: 0, z: 0 };
    const arranged = { ...emptySnapshot(), areas: { 'a-farm': seed.continents[0].areas[0].placement, 'a-harbor': { x: 4, y: 4 } }, rooms: { 'r-barn': { x: 1, y: 0, z: 0 } } };
    show(initialState(edited, emptyLog(), arranged));
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export map layout' }));
    expect(within(panel()).getByRole('status').textContent).toBe('Exported 1 room for the dsl world, 2 differences a layout cannot hold left out.');
    expect(JSON.parse(await read(blobs[0])).rooms).toEqual([{ id: 'r-barn', x: 5, y: 0 }]);
  });
});

it('writes a subzone that moved as a block as one entry, and names no room of it', async () => {
  show(arrange({ type: 'arrange-move', target: { level: 'subzone', id: 's-fields' }, x: 10, y: 10, meta: META }));
  fireEvent.click(within(panel()).getByRole('button', { name: 'Export map layout' }));
  expect(within(panel()).getByRole('status').textContent).toBe('Exported 1 subzone for the dsl world.');
  const layout = JSON.parse(await read(blobs[0]));
  expect(layout.subzones).toEqual([{ id: 's-fields', x: 10, y: 10 }]);
  expect(layout.rooms).toEqual([]);
});
