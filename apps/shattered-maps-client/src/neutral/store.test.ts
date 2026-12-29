import { emptyMap } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap } from '../testing/neutralFixtures';
import { emptyLog } from './review';
import { UNDO_LIMIT, activeMap, initialState, neutralReducer, type NeutralAction, type NeutralState } from './store';

const META = { at: '2026-11-07', note: 'checked' };
const run = (state: NeutralState, ...actions: NeutralAction[]): NeutralState => actions.reduce(neutralReducer, state);
const withCandidates = (): NeutralState => run(initialState(), { type: 'open-candidates', map: candidatesMap(), name: 'azah.json' });

describe('opening files', () => {
  it('opens a candidates file: shown at once, on its first continent, with a notice', () => {
    const state = withCandidates();
    expect(state.view).toBe('candidates');
    expect(state.focus).toEqual({ level: 'continent', id: 'c-green' });
    expect(state.candidatesName).toBe('azah.json');
    expect(state.notice).toEqual({ tone: 'ok', text: 'Opened azah.json.' });
    expect(activeMap(state)).toBe(state.candidates);
  });

  it('keeps the import report of a DslMapper document, and drops it when a plain map file is opened next', () => {
    const report = { rooms: 1, links: 0, continents: 1, areas: 1, unassignedRooms: 0, unlistedAreaRooms: 0, danglingExits: 0, unmapped: {}, notes: [] };
    const a = run(initialState(), { type: 'open-candidates', map: candidatesMap(), name: 'old.json', report });
    expect(a.importReport).toEqual(report);
    expect(run(a, { type: 'open-candidates', map: candidatesMap(), name: 'new.json' }).importReport).toBeNull();
  });

  it('opens an audited file: replaces it, keeps the log unless one comes with it, and shows it when nothing else is open', () => {
    const map = candidatesMap();
    const state = run(initialState(), { type: 'open-audited', map });
    expect(state.audited).toBe(map);
    expect(state.view).toBe('audited');
    expect(state.focus).toEqual({ level: 'continent', id: 'c-green' });
    const log = { version: 1 as const, decisions: [{ kind: 'room' as const, id: 'x', status: 'rejected' as const, at: '2026-11-01', note: '' }] };
    expect(run(state, { type: 'open-audited', map, log }).log).toBe(log);
    expect(run(state, { type: 'open-audited', map }).log).toBe(state.log);
  });

  it('opening the audited file while the candidates are shown leaves the candidates in view', () => {
    const state = run(withCandidates(), { type: 'focus', focus: { level: 'area', id: 'a-farm' } }, { type: 'open-audited', map: emptyMap() });
    expect(state.view).toBe('candidates');
    expect(state.focus).toEqual({ level: 'area', id: 'a-farm' });
  });

  it('empties the audited file and the log, and clears the view when it was the audited one', () => {
    const accepted = run(withCandidates(), { type: 'accept-room', id: 'r-gate', meta: META }, { type: 'view', view: 'audited' });
    expect(accepted.audited.continents).toHaveLength(1);
    const reset = run(accepted, { type: 'reset-audited' });
    expect(reset.audited.continents).toEqual([]);
    expect(reset.log.decisions).toEqual([]);
    expect(reset.focus).toBeNull();
    expect(reset.view).toBe('audited');
    // with the candidates on screen, the view stays where it was
    const reviewing = run(withCandidates(), { type: 'accept-room', id: 'r-gate', meta: META }, { type: 'reset-audited' });
    expect(reviewing.view).toBe('candidates');
    expect(reviewing.focus).toEqual({ level: 'continent', id: 'c-green' });
  });
});

describe('looking around', () => {
  it('switches view, keeping the focus when the other map has it and resetting it when not', () => {
    const accepted = run(withCandidates(), { type: 'accept-room', id: 'r-gate', meta: META }, { type: 'focus', focus: { level: 'area', id: 'a-farm' } });
    expect(run(accepted, { type: 'view', view: 'audited' }).focus).toEqual({ level: 'area', id: 'a-farm' });
    const harbor = run(accepted, { type: 'focus', focus: { level: 'area', id: 'a-harbor' } }, { type: 'view', view: 'audited' });
    expect(harbor.focus).toEqual({ level: 'continent', id: 'c-green' });
  });

  it('refuses the candidates view when none is open', () => {
    const state = run(initialState(), { type: 'view', view: 'candidates' });
    expect(state.view).toBe('audited');
    expect(state.notice).toEqual({ tone: 'error', text: 'Open a candidates file first.' });
  });

  it('zooming selects the room when the focus is a room, and clears the floor and the selection otherwise', () => {
    const base = run(withCandidates(), { type: 'floor', floor: 1 }, { type: 'select', selected: { kind: 'link', id: 'l1' } });
    expect(run(base, { type: 'focus', focus: { level: 'room', id: 'r-gate' } })).toMatchObject({ floor: null, selected: { kind: 'room', id: 'r-gate' } });
    expect(run(base, { type: 'focus', focus: { level: 'area', id: 'a-farm' } })).toMatchObject({ floor: null, selected: null });
    expect(run(base, { type: 'floor', floor: null }).floor).toBeNull();
  });

  it('shows a notice and takes it away', () => {
    const shown = run(initialState(), { type: 'notice', notice: { tone: 'error', text: 'x' } });
    expect(shown.notice).toEqual({ tone: 'error', text: 'x' });
    expect(run(shown, { type: 'notice', notice: null }).notice).toBeNull();
  });
});

describe('reviewing', () => {
  it('accepts a room and a link into the audited file, and says so', () => {
    const a = run(withCandidates(), { type: 'accept-room', id: 'r-gate', meta: META });
    expect(a.audited.continents[0].areas[0].subzones[0].rooms.map((r) => r.id)).toEqual(['r-gate']);
    expect(a.notice).toEqual({ tone: 'ok', text: 'Room accepted.' });
    const b = run(a, { type: 'accept-link', id: 'l1', meta: META });
    expect(b.audited.links.map((l) => l.id)).toEqual(['l1']);
    expect(b.notice).toEqual({ tone: 'ok', text: 'Link accepted.' });
  });

  it('turns a refused accept into an error notice and changes nothing else', () => {
    const a = run(withCandidates(), { type: 'accept-room', id: 'r-gate', meta: META });
    const again = run(a, { type: 'accept-room', id: 'r-gate', meta: META });
    expect(again.notice).toEqual({ tone: 'error', text: 'the room is already in the audited file' });
    expect(again.audited).toBe(a.audited);
    expect(again.log).toBe(a.log);
  });

  it('says to open candidates when asked to review with none open', () => {
    for (const action of [
      { type: 'accept-room', id: 'r-gate', meta: META },
      { type: 'accept-link', id: 'l1', meta: META },
      { type: 'accept-many', items: [], meta: META },
    ] as NeutralAction[])
      expect(run(initialState(), action).notice).toEqual({ tone: 'error', text: 'Open a candidates file first.' });
  });

  it('accepts many at once and reports what it skipped', () => {
    const items = [
      { kind: 'room' as const, id: 'r-gate' },
      { kind: 'room' as const, id: 'r-barn' },
      { kind: 'room' as const, id: 'nope' },
    ];
    const state = run(withCandidates(), { type: 'accept-many', items, meta: META });
    expect(state.notice).toEqual({ tone: 'ok', text: 'Accepted 2 of 3. 1 skipped: the room is not a live room of the candidates file.' });
    const none = run(withCandidates(), { type: 'accept-many', items: [{ kind: 'room', id: 'nope' }], meta: META });
    expect(none.notice?.tone).toBe('error');
    expect(run(withCandidates(), { type: 'accept-many', items: [{ kind: 'room', id: 'r-gate' }], meta: META }).notice).toEqual({ tone: 'ok', text: 'Accepted 1 of 1.' });
  });

  it('rejects and reopens, with errors for what cannot be', () => {
    const rejected = run(withCandidates(), { type: 'reject', kind: 'room', id: 'r-well', meta: META });
    expect(rejected.log.decisions.map((d) => [d.id, d.status])).toEqual([['r-well', 'rejected']]);
    expect(rejected.notice).toEqual({ tone: 'ok', text: 'Room rejected.' });
    expect(run(rejected, { type: 'reject', kind: 'link', id: 'l1', meta: META }).notice?.text).toBe('Link rejected.');
    expect(run(rejected, { type: 'reject', kind: 'room', id: 'r-well', meta: META }).notice).toEqual({ tone: 'error', text: 'the room is already rejected' });
    const back = run(rejected, { type: 'reopen', kind: 'room', id: 'r-well' });
    expect(back.log.decisions).toEqual([]);
    expect(back.notice).toEqual({ tone: 'ok', text: 'Back in the queue.' });
    expect(run(back, { type: 'reopen', kind: 'room', id: 'r-well' }).notice).toEqual({ tone: 'error', text: 'the room is not rejected' });
  });

  it('edits an audited room and link, and reports a refused edit', () => {
    const accepted = run(withCandidates(), { type: 'accept-link', id: 'l3', meta: META });
    const edited = run(accepted, { type: 'edit-room', id: 'r-gate', edits: { title: 'Great Gate' }, meta: META }, { type: 'edit-link', id: 'l3', edits: { to: 'r-barn' }, meta: META });
    expect(edited.audited.continents[0].areas[0].subzones[0].rooms[0].title).toBe('Great Gate');
    expect(edited.audited.links[0]).toMatchObject({ to: 'r-barn', state: 'candidate' });
    expect(edited.notice).toEqual({ tone: 'ok', text: 'Link changed.' });
    expect(run(edited, { type: 'edit-room', id: 'r-barn', edits: { title: 'x' }, meta: META }).notice).toEqual({ tone: 'error', text: 'the room is not in the audited file' });
    // a link edit works without candidates open too (the target must then be in the audited file)
    const alone = run(initialState(emptyMap(), emptyLog()), { type: 'edit-link', id: 'zz', edits: { to: null }, meta: META });
    expect(alone.notice).toEqual({ tone: 'error', text: 'the link is not in the audited file' });
  });
});

describe('applying a Builder layout file', () => {
  const layout = (positions: Record<number, { x: number; y: number }>) => ({ area: 'tiny.are', positions });
  const numbered = (): NeutralState => {
    const map = candidatesMap();
    const rooms = map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));
    const barn = rooms.find((r) => r.id === 'r-barn');
    if (barn) barn.vnum = 101;
    return run(initialState(), { type: 'open-audited', map });
  };

  it('places the rooms the file names, logs each, says how many, and keeps every room and link', () => {
    const state = numbered();
    const next = run(state, { type: 'apply-layout', layout: layout({ 100: { x: 4, y: 4 }, 101: { x: 5, y: 4 }, 777: { x: 0, y: 0 } }), fileName: 'tiny.layout.json', meta: META });
    const rooms = (s: NeutralState) => s.audited.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((z) => z.rooms)));
    expect(rooms(next).find((r) => r.id === 'r-gate')?.coords).toMatchObject({ x: 4, y: 4 });
    expect(rooms(next).find((r) => r.id === 'r-barn')?.coords).toMatchObject({ x: 5, y: 4 });
    expect(rooms(next).map((r) => r.id)).toEqual(rooms(state).map((r) => r.id));
    expect(next.audited.links).toEqual(state.audited.links);
    expect(next.log.decisions.map((d) => [d.id, d.status, d.edits])).toEqual([
      ['r-gate', 'edited', ['position']],
      ['r-barn', 'edited', ['position']],
    ]);
    expect(next.notice).toEqual({
      tone: 'ok',
      text: 'Placed 2 rooms from tiny.layout.json; 1 room number matched no room of the audited map (777).',
    });
  });

  it('says "1 room" for one room, and leaves the state as it was when nothing would change', () => {
    const state = numbered();
    const one = run(state, { type: 'apply-layout', layout: layout({ 101: { x: 9, y: 9 } }), fileName: 'a.layout.json', meta: META });
    expect(one.notice?.text).toBe('Placed 1 room from a.layout.json.');
    const none = run(state, { type: 'apply-layout', layout: layout({ 999: { x: 0, y: 0 } }), fileName: 'a.layout.json', meta: META });
    expect(none.audited).toBe(state.audited);
    expect(none.log).toBe(state.log);
    expect(none.notice).toEqual({ tone: 'error', text: 'a.layout.json changes nothing: no room number in it matches a room of the audited map.' });
  });
});

describe('arranging by hand', () => {
  const audited = (): NeutralState => run(initialState(), { type: 'open-audited', map: candidatesMap() });
  const roomAt = (state: NeutralState, id: string) =>
    state.audited.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms))).find((r) => r.id === id)?.coords;
  const move = (state: NeutralState, level: 'continent' | 'area' | 'subzone' | 'room', id: string, x: number, y: number) =>
    run(state, { type: 'arrange-move', target: { level, id }, x, y, meta: META });

  it('moves a room: the audited map has it there, the seed value is kept, and the room gets one log line', () => {
    const state = move(audited(), 'room', 'r-barn', 5, 6);
    expect(roomAt(state, 'r-barn')).toEqual({ x: 5, y: 6, z: 0 });
    expect(state.arranged.rooms).toEqual({ 'r-barn': { x: 1, y: 0, z: 0 } });
    expect(state.log.decisions).toEqual([{ kind: 'room', id: 'r-barn', status: 'edited', at: '2026-11-07', note: 'checked: moved by hand', edits: ['position'] }]);
    expect(state.notice).toEqual({ tone: 'ok', text: 'Moved 1 room.' });
  });

  it('keeps the FIRST seed value through later moves of the same thing', () => {
    const state = move(move(audited(), 'room', 'r-barn', 5, 6), 'room', 'r-barn', 7, 7);
    expect(state.arranged.rooms['r-barn']).toEqual({ x: 1, y: 0, z: 0 });
    expect(state.undo).toHaveLength(2);
  });

  it('moves an area and a continent without a log line (the log has rooms and links only)', () => {
    const area = move(audited(), 'area', 'a-farm', 9, 9);
    expect(area.audited.continents[0].areas[0].placement).toEqual({ x: 9, y: 9, w: 2, h: 1 });
    expect(area.arranged.areas).toEqual({ 'a-farm': { x: 0, y: 0, w: 2, h: 1 } });
    expect(area.log.decisions).toEqual([]);
    expect(area.notice?.text).toBe('Moved 1 area.');
    const continent = move(area, 'continent', 'c-green', 3, 3);
    expect(continent.audited.continents[0].placement).toEqual({ x: 3, y: 3, w: 2, h: 1 }); // a first box as large as the box its placed areas span
    expect(continent.arranged.continents).toEqual({ 'c-green': null });
  });

  it('moves a subzone as a block: one log line per placed room that went', () => {
    const state = move(audited(), 'subzone', 's-quay', 4, 4);
    expect(roomAt(state, 'r-quay')).toEqual({ x: 4, y: 4, z: 1 });
    expect(state.log.decisions.map((d) => d.id)).toEqual(['r-quay']);
    const fields = move(audited(), 'subzone', 's-fields', 10, 10);
    expect(fields.log.decisions.map((d) => d.id).sort()).toEqual(['r-barn', 'r-gate', 'r-well']);
    expect(fields.notice?.text).toBe('Moved 3 rooms.');
  });

  it('a refused move stages nothing: no map change, no log line, no undo step, an error notice', () => {
    const before = audited();
    const refused = move(before, 'room', 'r-barn', 0, 0); // r-gate is there
    expect(refused.audited).toBe(before.audited);
    expect(refused.log).toBe(before.log);
    expect(refused.arranged).toBe(before.arranged);
    expect(refused.undo).toEqual([]);
    expect(refused.notice).toEqual({ tone: 'error', text: 'That cell is taken.' });
  });

  it('says so when the thing is already there, and changes nothing', () => {
    const before = audited();
    const same = move(before, 'room', 'r-gate', 0, 0);
    expect(same.audited).toBe(before.audited);
    expect(same.undo).toEqual([]);
    expect(same.notice).toEqual({ tone: 'ok', text: 'It is already there.' });
  });

  it('works on the audited file only', () => {
    const state = run(withCandidates(), { type: 'arrange-move', target: { level: 'room', id: 'r-barn' }, x: 5, y: 6, meta: META });
    expect(state.notice).toEqual({ tone: 'error', text: 'Arranging works on the audited file: switch to it first.' });
    expect(state.undo).toEqual([]);
  });

  it('puts a thing back where the seed had it: the map, the seed record and a log line; a second reset says it is already there', () => {
    const moved = move(move(audited(), 'room', 'r-barn', 5, 6), 'area', 'a-farm', 9, 9);
    const back = run(moved, { type: 'arrange-reset', target: { level: 'room', id: 'r-barn' }, meta: META });
    expect(roomAt(back, 'r-barn')).toEqual({ x: 1, y: 0, z: 0 });
    expect(back.arranged.rooms).toEqual({});
    expect(back.arranged.areas).toEqual({ 'a-farm': { x: 0, y: 0, w: 2, h: 1 } });
    expect(back.log.decisions.at(-1)).toMatchObject({ id: 'r-barn', note: 'checked: put back where the seed had it', edits: ['position'] });
    expect(back.notice?.text).toBe('Put back 1 room.');
    const again = run(back, { type: 'arrange-reset', target: { level: 'room', id: 'r-barn' }, meta: META });
    expect(again.audited).toBe(back.audited);
    expect(again.notice).toEqual({ tone: 'ok', text: 'It is already where the seed had it.' });
  });

  it('puts a whole subzone back, from its moved rooms', () => {
    const moved = move(audited(), 'subzone', 's-fields', 10, 10);
    const back = run(moved, { type: 'arrange-reset', target: { level: 'subzone', id: 's-fields' }, meta: META });
    expect(back.audited.continents).toEqual(audited().audited.continents);
    expect(back.arranged.rooms).toEqual({});
  });

  it('lands a free move on its decimals, keeps the whole-cell seed, and a refused free move stages nothing (E5)', () => {
    const free = run(audited(), { type: 'arrange-move', target: { level: 'room', id: 'r-barn' }, x: 5.25, y: 6.5, mode: 'free', meta: META });
    expect(roomAt(free, 'r-barn')).toEqual({ x: 5.25, y: 6.5, z: 0 });
    expect(free.arranged.rooms).toEqual({ 'r-barn': { x: 1, y: 0, z: 0 } });
    const snapped = run(audited(), { type: 'arrange-move', target: { level: 'room', id: 'r-barn' }, x: 5.25, y: 6.5, meta: META });
    expect(roomAt(snapped, 'r-barn')).toEqual({ x: 5, y: 7, z: 0 }); // no mode is snap
    const near = run(free, { type: 'arrange-move', target: { level: 'room', id: 'r-gate' }, x: 5.5, y: 6.5, mode: 'free', meta: META });
    expect(near.notice).toEqual({ tone: 'error', text: 'That is within half a cell of another room.' });
    expect(near.audited).toBe(free.audited);
    expect(near.undo).toBe(free.undo);
  });

  it('undo and put back return the exact stored decimals after a free move (E15)', () => {
    const decimals = run(audited(), { type: 'arrange-move', target: { level: 'room', id: 'r-barn' }, x: 5.25, y: 6.5, mode: 'free', meta: META });
    const further = run(decimals, { type: 'arrange-move', target: { level: 'room', id: 'r-barn' }, x: 8.75, y: 2.1, mode: 'free', meta: META });
    expect(roomAt(run(further, { type: 'arrange-undo' }), 'r-barn')).toEqual({ x: 5.25, y: 6.5, z: 0 });
    expect(roomAt(run(further, { type: 'arrange-undo' }, { type: 'arrange-undo' }), 'r-barn')).toEqual({ x: 1, y: 0, z: 0 });
    const back = run(further, { type: 'arrange-reset', target: { level: 'room', id: 'r-barn' }, meta: META });
    expect(roomAt(back, 'r-barn')).toEqual({ x: 1, y: 0, z: 0 });
    expect(roomAt(run(back, { type: 'arrange-undo' }), 'r-barn')).toEqual({ x: 8.75, y: 2.1, z: 0 });
  });

  it('undoes the last step: the map, the seed record and the log line go back; undoing nothing says so', () => {
    const one = move(audited(), 'room', 'r-barn', 5, 6);
    const two = move(one, 'room', 'r-well', 8, 8);
    const undone = run(two, { type: 'arrange-undo' });
    expect(roomAt(undone, 'r-well')).toEqual({ x: 1, y: 1, z: 0 });
    expect(roomAt(undone, 'r-barn')).toEqual({ x: 5, y: 6, z: 0 });
    expect(undone.log).toEqual(one.log);
    expect(undone.arranged).toEqual(one.arranged);
    expect(undone.notice).toEqual({ tone: 'ok', text: 'Took back the last move.' });
    const all = run(undone, { type: 'arrange-undo' });
    expect(all.audited.continents).toEqual(audited().audited.continents);
    expect(all.log.decisions).toEqual([]);
    expect(all.arranged).toEqual({ continents: {}, areas: {}, rooms: {} });
    expect(run(all, { type: 'arrange-undo' }).notice).toEqual({ tone: 'error', text: 'There is nothing to undo.' });
  });

  it('undoes a reset (the thing goes back where the curator had it, and the seed record again has the seed)', () => {
    const moved = move(audited(), 'room', 'r-barn', 5, 6);
    const undone = run(run(moved, { type: 'arrange-reset', target: { level: 'room', id: 'r-barn' }, meta: META }), { type: 'arrange-undo' });
    expect(roomAt(undone, 'r-barn')).toEqual({ x: 5, y: 6, z: 0 });
    expect(undone.arranged).toEqual(moved.arranged);
    expect(undone.log).toEqual(moved.log);
  });

  it('keeps at most 50 steps to undo', () => {
    let state = audited();
    for (let i = 0; i < 53; i += 1) state = move(state, 'room', 'r-barn', 20 + (i % 2), 20);
    expect(state.undo).toHaveLength(UNDO_LIMIT);
  });

  it('any other change to the audited file or the log drops the undo steps (they would no longer fit); looking around keeps them', () => {
    const moved = move(audited(), 'room', 'r-barn', 5, 6);
    expect(run(moved, { type: 'focus', focus: { level: 'area', id: 'a-farm' } }).undo).toHaveLength(1);
    expect(run(moved, { type: 'select', selected: { kind: 'room', id: 'r-gate' } }).undo).toHaveLength(1);
    const edited = run(moved, { type: 'edit-room', id: 'r-gate', edits: { title: 'Iron Gate' }, meta: META });
    expect(edited.undo).toEqual([]);
    expect(edited.arranged).toEqual(moved.arranged);
    expect(run(edited, { type: 'arrange-undo' }).notice?.tone).toBe('error');
  });

  it('opening or emptying the audited file forgets the seed record and the undo steps', () => {
    const moved = move(audited(), 'room', 'r-barn', 5, 6);
    for (const action of [{ type: 'open-audited', map: candidatesMap() } as const, { type: 'reset-audited' } as const]) {
      const next = run(moved, action);
      expect(next.arranged).toEqual({ continents: {}, areas: {}, rooms: {} });
      expect(next.undo).toEqual([]);
    }
  });

  it('a Builder layout also keeps the seed values and can be undone', () => {
    const map = candidatesMap();
    const barn = map.continents[0].areas[0].subzones[0].rooms.find((r) => r.id === 'r-barn');
    if (barn) barn.vnum = 101;
    const numbered = run(initialState(), { type: 'open-audited', map });
    const placed = run(numbered, { type: 'apply-layout', layout: { area: 'tiny.are', positions: { 101: { x: 9, y: 9 } } }, fileName: 'a.layout.json', meta: META });
    expect(placed.arranged.rooms['r-barn']).toEqual({ x: 1, y: 0, z: 0 });
    const undone = run(placed, { type: 'arrange-undo' });
    expect(roomAt(undone, 'r-barn')).toEqual({ x: 1, y: 0, z: 0 });
    expect(undone.log).toEqual(numbered.log);
  });
});

describe('arranging without a note', () => {
  it('writes the log line without a lead when the curator gave no note', () => {
    const state = run(run(initialState(), { type: 'open-audited', map: candidatesMap() }), { type: 'arrange-move', target: { level: 'room', id: 'r-barn' }, x: 5, y: 6, meta: { at: '2026-11-07' } });
    expect(state.log.decisions[0].note).toBe('moved by hand');
  });
});

describe('putting several things back in one step', () => {
  it('puts every named thing back and undoes the lot as one step', () => {
    let state = run(initialState(), { type: 'open-audited', map: candidatesMap() });
    for (const [id, x, y] of [['r-barn', 5, 6], ['r-well', 8, 8]] as const)
      state = run(state, { type: 'arrange-move', target: { level: 'room', id }, x, y, meta: META });
    const back = run(state, {
      type: 'arrange-reset',
      target: [{ level: 'room', id: 'r-barn' }, { level: 'room', id: 'r-well' }, { level: 'room', id: 'r-gate' }],
      meta: META,
    });
    expect(back.audited.continents).toEqual(candidatesMap().continents);
    expect(back.arranged).toEqual({ continents: {}, areas: {}, rooms: {} });
    expect(back.undo).toHaveLength(3);
    expect(back.notice?.text).toBe('Put back 2 rooms.');
    expect(run(back, { type: 'arrange-undo' }).audited).toEqual(state.audited);
  });

  it('says nothing was moved for an empty list or for things that never moved', () => {
    const state = run(initialState(), { type: 'open-audited', map: candidatesMap() });
    expect(run(state, { type: 'arrange-reset', target: [], meta: META }).notice?.text).toBe('It is already where the seed had it.');
    expect(run(state, { type: 'arrange-reset', target: [{ level: 'room', id: 'r-gate' }], meta: META }).undo).toEqual([]);
  });
});

describe('applying a map layout file', () => {
  const opened = (): NeutralState => run(initialState(), { type: 'open-audited', map: candidatesMap() });
  const layout = (rooms: { id: string; x: number; y: number }[], areas: { id: string; x: number; y: number }[] = []) => ({
    world: 'dsl' as const,
    continents: [],
    areas,
    subzones: [],
    rooms,
  });
  const apply = (state: NeutralState, file: ReturnType<typeof layout>): NeutralState => run(state, { type: 'apply-map-layout', layout: file, fileName: 'mine.json', meta: META });

  it('moves what it names, writes one line per room, keeps the seed value, and one Undo takes it all back', () => {
    const state = opened();
    const next = apply(state, layout([{ id: 'r-barn', x: 7, y: 7 }], [{ id: 'a-farm', x: 3, y: 3 }]));
    expect(next.audited.continents[0].areas[0].placement).toEqual({ x: 3, y: 3, w: 2, h: 1 });
    expect(next.audited.continents[0].areas[0].subzones[0].rooms[1].coords).toEqual({ x: 7, y: 7, z: 0 });
    expect(next.log.decisions).toEqual([{ kind: 'room', id: 'r-barn', status: 'edited', at: '2026-11-07', note: 'checked: placed from mine.json', edits: ['position'] }]);
    expect(next.arranged.rooms['r-barn']).toEqual({ x: 1, y: 0, z: 0 });
    expect(next.arranged.areas['a-farm']).toEqual({ x: 0, y: 0, w: 2, h: 1 });
    expect(next.notice).toEqual({ tone: 'ok', text: 'Placed 1 area and 1 room from mine.json.' });
    const undone = run(next, { type: 'arrange-undo' });
    expect(undone.audited.continents).toEqual(state.audited.continents);
    expect(undone.log).toEqual(state.log);
  });

  it('refuses the whole file when the map lacks an id it names, naming the reason and how many more, and changes nothing', () => {
    const state = opened();
    const one = apply(state, layout([{ id: 'r-barn', x: 7, y: 7 }, { id: 'nowhere', x: 1, y: 1 }]));
    expect(one.audited).toBe(state.audited);
    expect(one.undo).toEqual([]);
    expect(one.notice?.tone).toBe('error');
    expect(one.notice?.text).toMatch(/^mine\.json was not applied: .*nowhere/);
    expect(one.notice?.text).not.toContain('more)');
    const many = apply(state, layout([{ id: 'n1', x: 1, y: 1 }, { id: 'n2', x: 2, y: 2 }, { id: 'n3', x: 3, y: 3 }]));
    expect(many.notice?.text).toMatch(/\(and 2 more\)$/);
  });

  it('says it changes nothing when everything already stands where it says', () => {
    const state = opened();
    const same = apply(state, layout([{ id: 'r-gate', x: 0, y: 0 }]));
    expect(same.audited).toBe(state.audited);
    expect(same.notice).toEqual({ tone: 'error', text: 'mine.json changes nothing: everything it names already stands where it says.' });
  });

  it('keeps the undo list (it is one of the arranging steps), unlike an edit of a room', () => {
    const first = apply(opened(), layout([{ id: 'r-barn', x: 7, y: 7 }]));
    const second = apply(first, layout([{ id: 'r-well', x: 9, y: 9 }]));
    expect(second.undo).toHaveLength(2);
  });
});

describe('the shared map on the editor host', () => {
  const shared = (): NeutralState => run(initialState(), { type: 'open-audited', map: candidatesMap() });

  it('starts without a revision, and a sync replaces the audited file, the log and the seed record, and forgets the undo steps', () => {
    const state = run(shared(), { type: 'arrange-move', target: { level: 'room', id: 'r-barn' }, x: 5, y: 6, meta: META });
    expect(state.serviceRevision).toBeNull();
    expect(state.undo).toHaveLength(1);
    const map = candidatesMap();
    const synced = run(state, { type: 'service-sync', map, log: emptyLog(), arranged: initialState().arranged, revision: 7, notice: { tone: 'ok', text: 'Loaded.' } });
    expect(synced.audited).toBe(map);
    expect(synced.arranged).toEqual(initialState().arranged);
    expect(synced.undo).toEqual([]);
    expect(synced.view).toBe('audited');
    expect(synced.serviceRevision).toBe(7);
    expect(synced.notice).toEqual({ tone: 'ok', text: 'Loaded.' });
  });

  it('keeps looking at the same place when it is still in the new copy, and starts from the top when it is gone', () => {
    const at = run(shared(), { type: 'focus', focus: { level: 'area', id: 'a-farm' } });
    const kept = run(at, { type: 'service-sync', map: candidatesMap(), log: emptyLog(), arranged: initialState().arranged, revision: 2 });
    expect(kept.focus).toEqual({ level: 'area', id: 'a-farm' });
    expect(kept.notice).toBeNull();
    const gone = run(at, { type: 'service-sync', map: emptyMap(), log: emptyLog(), arranged: initialState().arranged, revision: 3 });
    expect(gone.focus).not.toEqual({ level: 'area', id: 'a-farm' });
    const world = run(shared(), { type: 'focus', focus: { level: 'world' } });
    expect(run(world, { type: 'service-sync', map: emptyMap(), log: emptyLog(), arranged: initialState().arranged, revision: 3 }).focus).toEqual({ level: 'world' });
  });

  it('records a new revision after a save without touching the work, and keeps the previous notice when none is given', () => {
    const state = run(shared(), { type: 'notice', notice: { tone: 'ok', text: 'earlier' } });
    const saved = run(state, { type: 'service-revision', revision: 4 });
    expect(saved.serviceRevision).toBe(4);
    expect(saved.audited).toBe(state.audited);
    expect(saved.notice).toEqual({ tone: 'ok', text: 'earlier' });
    expect(run(state, { type: 'service-revision', revision: 5, notice: { tone: 'ok', text: 'Saved.' } }).notice).toEqual({ tone: 'ok', text: 'Saved.' });
  });
});

describe('creating an entry by hand', () => {
  it('makes the new map the audited file, shows it, and points at the new thing', () => {
    const map = candidatesMap();
    const state = run(initialState(), { type: 'open-candidates', map: candidatesMap(), name: 'azah.json' });
    const created = run(state, { type: 'create-entry', map, focus: { level: 'subzone', id: 's-fields' }, selected: { kind: 'room', id: 'r-gate' }, text: 'Created the room.' });
    expect(created.audited).toBe(map);
    expect(created.view).toBe('audited');
    expect(created.focus).toEqual({ level: 'subzone', id: 's-fields' });
    expect(created.selected).toEqual({ kind: 'room', id: 'r-gate' });
    expect(created.notice).toEqual({ tone: 'ok', text: 'Created the room.' });
    expect(created.candidates).toBe(state.candidates);
  });

  it('keeps where you were looking when no place is given, and selects nothing', () => {
    const state = run(initialState(), { type: 'open-audited', map: candidatesMap() }, { type: 'focus', focus: { level: 'area', id: 'a-farm' } }, { type: 'select', selected: { kind: 'room', id: 'r-gate' } });
    const created = run(state, { type: 'create-entry', map: candidatesMap(), text: 'Created an exit.' });
    expect(created.focus).toEqual({ level: 'area', id: 'a-farm' });
    expect(created.selected).toBeNull();
  });
});

describe('going to a room named by id (a stairs arrow, an exit that leaves the picture)', () => {
  const looking = (): NeutralState => run(withCandidates(), { type: 'focus', focus: { level: 'subzone', id: 's-fields' } }, { type: 'floor', floor: 3 }, { type: 'select', selected: { kind: 'link', id: 'l1' } });

  it('puts the focus on the room\'s subzone, the floor on its floor and the room selected, in one step', () => {
    const before = looking();
    const after = neutralReducer(before, { type: 'go-to', roomId: 'r-quay' });
    expect(after.focus).toEqual({ level: 'subzone', id: 's-quay' });
    expect(after.floor).toBe(1);
    expect(after.selected).toEqual({ kind: 'room', id: 'r-quay' });
    expect(after.notice).toBe(before.notice);
    expect({ ...after, focus: before.focus, floor: before.floor, selected: before.selected }).toEqual(before); // nothing else moved
  });

  it('stays in the subzone for a room on another floor of it, and changes the floor', () => {
    const base = run(withCandidates(), { type: 'focus', focus: { level: 'subzone', id: 's-fields' } });
    const map = activeMap(base);
    map.continents[0].areas[0].subzones[0].rooms[2].coords = { x: 1, y: 1, z: 2 }; // The Well is up a floor
    const after = neutralReducer({ ...base, floor: 0 }, { type: 'go-to', roomId: 'r-well' });
    expect(after.focus).toEqual({ level: 'subzone', id: 's-fields' });
    expect(after.floor).toBe(2);
    expect(after.selected).toEqual({ kind: 'room', id: 'r-well' });
  });

  it('opens the picture of a room with no position on its busiest floor (no floor chosen)', () => {
    const base = looking();
    delete activeMap(base).continents[0].areas[0].subzones[0].rooms[1].coords;
    expect(neutralReducer(base, { type: 'go-to', roomId: 'r-barn' }).floor).toBeNull();
  });

  it.each([
    ['a room that is not in the map', 'r-gone'],
    ['an alias', 'r-old'],
  ])('says so, and changes nothing else, for %s', (_name, roomId) => {
    const before = looking();
    const after = neutralReducer(before, { type: 'go-to', roomId });
    expect(after.notice).toEqual({ tone: 'error', text: 'That room is not in this map.' });
    expect({ ...after, notice: before.notice }).toEqual(before);
  });

  it('looks in the map being shown: a room of the candidates is not there once the audited file is shown', () => {
    const audited = run(withCandidates(), { type: 'view', view: 'audited' });
    expect(neutralReducer(audited, { type: 'go-to', roomId: 'r-quay' }).notice).toEqual({ tone: 'error', text: 'That room is not in this map.' });
  });
});

describe('choosing a place from a search, and going back', () => {
  const at = (focus: NeutralState['focus'], floor: number | null = null, selected: NeutralState['selected'] = null): NeutralState => ({ ...withCandidates(), focus, floor, selected });

  it('looks at a room\'s place without selecting it when asked (an area chosen from the results)', () => {
    const after = neutralReducer(at({ level: 'continent', id: 'c-green' }, null, { kind: 'room', id: 'r-gate' }), { type: 'go-to', roomId: 'r-quay', select: false });
    expect(after.focus).toEqual({ level: 'subzone', id: 's-quay' });
    expect(after.floor).toBe(1);
    expect(after.selected).toBeNull();
    expect(neutralReducer(at(null), { type: 'go-to', roomId: 'r-quay', select: true }).selected).toEqual({ kind: 'room', id: 'r-quay' });
  });

  it('goes back to the focus, the floor and the room that were selected', () => {
    const state = at({ level: 'subzone', id: 's-quay' }, 1, { kind: 'room', id: 'r-quay' });
    const after = neutralReducer(state, { type: 'go-back', focus: { level: 'subzone', id: 's-fields' }, floor: 0, selected: { kind: 'room', id: 'r-barn' } });
    expect(after.focus).toEqual({ level: 'subzone', id: 's-fields' });
    expect(after.floor).toBe(0);
    expect(after.selected).toEqual({ kind: 'room', id: 'r-barn' });
    expect(after.notice).toBe(state.notice);
  });

  it('goes back to a picture of boxes with nothing selected, and to a selected link', () => {
    const state = at({ level: 'subzone', id: 's-quay' }, 1);
    expect(neutralReducer(state, { type: 'go-back', focus: { level: 'continent', id: 'c-green' }, floor: null, selected: null })).toMatchObject({ focus: { level: 'continent', id: 'c-green' }, floor: null, selected: null });
    expect(neutralReducer(state, { type: 'go-back', focus: { level: 'world', id: 'world' }, floor: null, selected: { kind: 'link', id: 'l1' } }).selected).toEqual({ kind: 'link', id: 'l1' });
  });

  it('drops a selection that is gone, and keeps the place', () => {
    const state = at({ level: 'subzone', id: 's-quay' }, 1);
    expect(neutralReducer(state, { type: 'go-back', focus: { level: 'subzone', id: 's-fields' }, floor: 0, selected: { kind: 'room', id: 'r-gone' } })).toMatchObject({ focus: { level: 'subzone', id: 's-fields' }, selected: null });
    expect(neutralReducer(state, { type: 'go-back', focus: { level: 'subzone', id: 's-fields' }, floor: 0, selected: { kind: 'link', id: 'l-gone' } }).selected).toBeNull();
  });

  it.each([
    ['a place that is not in the map any more', { level: 'area', id: 'a-gone' } as const],
    ['no place at all', null],
  ])('falls back to the start of the map, with a notice, for %s', (_name, focus) => {
    const state = at({ level: 'subzone', id: 's-quay' }, 1, { kind: 'room', id: 'r-quay' });
    const after = neutralReducer(state, { type: 'go-back', focus, floor: 2, selected: { kind: 'room', id: 'r-barn' } });
    expect(after.focus).toEqual({ level: 'continent', id: 'c-green' });
    expect(after.floor).toBeNull();
    expect(after.selected).toBeNull();
    expect(after.notice).toEqual({ tone: 'ok', text: 'The place you started from is not in this map any more, so this is the start of the map.' });
  });
});

describe('after an entry is removed', () => {
  const start = (): NeutralState => initialState(candidatesMap());

  it('keeps a selection that is still there and drops one that is gone, going back to the start of the map if the place is gone', () => {
    const base = start();
    const without = candidatesMap();
    const link = without.links[0].id;
    const room = without.links[0].from;
    const selected = run(base, { type: 'select', selected: { kind: 'link', id: link } });
    expect(run(selected, { type: 'remove-entry', map: without, text: 'Deleted.' }).selected).toEqual({ kind: 'link', id: link });
    const emptied = run(selected, { type: 'remove-entry', map: emptyMap(), text: 'Deleted.' });
    expect(emptied).toMatchObject({ selected: null, focus: null, notice: { tone: 'ok', text: 'Deleted.' } });
    const onRoom = run(base, { type: 'select', selected: { kind: 'room', id: room } });
    expect(run(onRoom, { type: 'remove-entry', map: without, text: 'Deleted.' }).selected).toEqual({ kind: 'room', id: room });
    expect(run(base, { type: 'remove-entry', map: without, text: 'Deleted.' }).selected).toBeNull();
    const nowhere = { ...base, focus: null };
    expect(run(nowhere, { type: 'remove-entry', map: without, text: 'Deleted.' }).focus).not.toBeNull();
  });
});
