// What the logs say a published room looks like now, and bringing the map up to it.
import { applyAudit } from '../publish/applyAudit.js';
import { LIMITS, type MapFile } from '../schema.js';
import { area, link, room, subzone } from '../testing/fixtures.js';
import { validateMapFile } from '../validate.js';
import { createRoomAudit, emptyAuditState, newestDescription, type RoomAuditState } from './roomAudit.js';

const TARGET = 'game.test:4000';
const LONG = 'The old hall stretches away into the dark, its pillars carved with the names of nobody at all, and dust lies deep.';

/** A map of two rooms with titles of their own, and one whose long description names it. */
function map(): MapFile {
  const links = [link('l1', 'hall', 'N', 'yard', { state: 'confirmed', confidence: 1 })];
  return {
    version: 1,
    continents: [
      {
        id: 'c',
        name: 'C',
        areas: [
          area('a', [
            subzone('s', [
              room('hall', 'Hall', { exits: { N: 'l1' }, description: 'A hall.' }),
              room('yard', 'Yard', { description: 'A yard.' }),
              room('old', 'Old Name', { description: LONG }),
            ]),
          ]),
        ],
      },
    ],
    links,
  };
}

let clock = Date.parse('2026-05-01T10:00:00Z');
const at = (day?: string): string => {
  clock = day ? Date.parse(`${day}T10:00:00Z`) : clock + 2000;
  return new Date(clock).toISOString();
};
const record = (type: string, payload: unknown, day?: string): string => JSON.stringify({ type, timestamp: at(day), payload });
const connect = (day: string) => record('game:remote-server:connect', { host: 'game.test', port: 4000 }, day);
/** What the game prints for a room, then its room data. */
const view = (title: string, description: string | null, exits: string[]) => [
  record('game:remote-server:raw', { data: description === null ? '' : `${title}\n${description}\n[Exits: ${exits.join(' ')}]\n` }),
  record('game:remote-server:gmcp', { data: `room_data ${JSON.stringify({ room: title, sector: 'city', exits })}` }),
];

function audit(lines: string[], state?: RoomAuditState): RoomAuditState {
  const run = createRoomAudit(map(), { targets: [TARGET], ...(state ? { state } : {}) });
  for (const line of lines) run.line(line);
  return run.state();
}

describe('createRoomAudit', () => {
  it('keeps for a sure room the newest title, text and exits and every distinct text with its first and last day', () => {
    const state = audit([
      connect('2026-05-01'),
      ...view('Hall', 'A hall.', ['north']),
      connect('2026-05-03'),
      ...view('Hall', 'A hall, newly swept.', ['north']),
      connect('2026-05-05'),
      ...view('Hall', 'A hall,   newly swept.', ['north']),
    ]);
    expect(state.rooms.hall).toMatchObject({ title: 'Hall', exits: ['N'], day: '2026-05-05' });
    expect(state.rooms.hall.descriptions).toEqual([
      { text: 'A hall.', first: '2026-05-01', last: '2026-05-01' },
      { text: 'A hall,   newly swept.', first: '2026-05-03', last: '2026-05-05' },
    ]);
    expect(newestDescription(state.rooms.hall).last).toBe('2026-05-05');
    expect(state.sure).toBe(3);
  });

  it('accepts a new exit on the only room of a title while its text is still the published one, and not otherwise', () => {
    const same = audit([connect('2026-05-01'), ...view('Hall', 'A  hall.', ['north', 'east'])]);
    expect(same.rooms.hall.exits).toEqual(['N', 'E']);
    const changed = audit([connect('2026-05-01'), ...view('Hall', 'Another hall.', ['north', 'east'])]);
    expect(changed.rooms).toEqual({});
  });

  it('accepts a renamed room by its whole long description, and believes nothing it cannot read or place', () => {
    const state = audit([
      connect('2026-05-01'),
      ...view('Brand New Name', LONG, ['south']),
      ...view('Unknown Place', 'Short and unknown.', ['north']),
      ...view('Another Unknown', `${LONG} And more.`, ['north']),
      ...view('Hall', null, ['north']), // brief: the data without the text
    ]);
    expect(Object.keys(state.rooms)).toEqual(['old']);
    expect(state.rooms.old.title).toBe('Brand New Name');
    expect(state.renamed).toBe(1);
  });

  it('believes neither of two rooms that share a title and text, and ignores rooms the map holds no text for', () => {
    const twins = map();
    const rooms = twins.continents[0].areas[0].subzones[0].rooms;
    rooms.push(room('twin-a', 'Twin', { description: LONG }), room('twin-b', 'Twin', { description: LONG }), room('bare', 'Bare'), room('short', 'Short', { description: 'Tiny.' }));
    rooms.push(room('gone', 'Gone', { description: LONG, aliasOf: 'hall' }));
    const run = createRoomAudit(twins, { targets: [TARGET] });
    for (const line of [connect('2026-05-01'), ...view('Twin', LONG, []), ...view('Renamed', LONG, []), ...view('Bare', 'Anything.', ['up'])]) run.line(line);
    // LONG is the text of three rooms: a renamed view cannot be placed
    expect(Object.keys(run.state().rooms)).toEqual([]);
    expect(run.state().renamed).toBe(0);
  });

  it('does not believe a sure room whose view prints another room\'s text', () => {
    const state = audit([connect('2026-05-01'), ...view('Hall', LONG, ['north'])]);
    expect(state.rooms).toEqual({});
    expect(state.elsewhere).toBe(1);
  });

  it('continues from a saved state, and an older day does not overwrite a newer one', () => {
    const first = audit([connect('2026-05-09'), ...view('Hall', 'Newest.', ['north'])]);
    const state = audit([connect('2026-05-02'), ...view('Hall', 'Newest.', ['north']), ...view('Hall', 'Newest.', ['north', 'up'])], first);
    expect(state.rooms.hall).toMatchObject({ exits: ['N'], day: '2026-05-09' });
    expect(state.rooms.hall.descriptions).toEqual([{ text: 'Newest.', first: '2026-05-02', last: '2026-05-09' }]);
  });
});

describe('applyAudit', () => {
  const state = (): RoomAuditState => ({
    ...emptyAuditState(),
    rooms: {
      hall: {
        title: 'Great Hall',
        exits: ['N', 'E'],
        day: '2026-05-05',
        descriptions: [
          { text: 'A swept hall.', first: '2026-05-03', last: '2026-05-05' },
          { text: 'A hall.', first: '2026-05-01', last: '2026-05-01' },
        ],
      },
      yard: { title: 'Yard', exits: [], day: '2026-05-04', descriptions: [{ text: 'A yard.', first: '2026-05-04', last: '2026-05-04' }] },
      gone: { title: 'Gone', exits: [], day: '2026-05-04', descriptions: [{ text: 'x', first: 'd', last: 'd' }] },
    },
  });

  it('lets the newest title and text win, adds exits as unknown, removes nothing and lists what changed', () => {
    const before = map();
    const { map: out, report, history } = applyAudit(before, state());
    const [hall, yard] = out.continents[0].areas[0].subzones[0].rooms;
    expect(hall).toMatchObject({ title: 'Great Hall', description: 'A swept hall.' });
    expect(hall.exits.N).toBe('l1');
    expect(out.links.find((l) => l.id === hall.exits.E)).toMatchObject({ from: 'hall', dir: 'E', to: null, state: 'unknown-target' });
    expect(yard.description).toBe('A yard.');
    expect(report).toMatchObject({ rooms: 2, titles: 1, descriptions: 1, exits: 1, unknown: 1, withheld: [] });
    expect(report.changes).toEqual([{ roomId: 'hall', areaId: 'a', title: { from: 'Hall', to: 'Great Hall' }, description: true, exits: ['E'] }]);
    expect(history.a.hall.map((d) => d.text)).toEqual(['A swept hall.', 'A hall.']);
    expect(history.a.yard).toBeUndefined(); // only one text: no history
    expect(validateMapFile(out)).toMatchObject({ ok: true });
    expect(before).toEqual(map());
  });

  it('keeps the published text in the history when the logs never showed it', () => {
    const seen = state();
    seen.rooms.yard.descriptions = [{ text: 'A new yard.', first: '2026-05-04', last: '2026-05-04' }];
    expect(applyAudit(map(), seen).history.a.yard).toEqual([
      { text: 'A yard.', first: '', last: '' },
      { text: 'A new yard.', first: '2026-05-04', last: '2026-05-04' },
    ]);
  });

  it('ignores spaces around a title, and keeps the title and text of a held room while still adding its exits', () => {
    const spaced = state();
    spaced.rooms.hall.title = 'Hall ';
    expect(applyAudit(map(), spaced).report.titles).toBe(0);
    const { map: out, report } = applyAudit(map(), state(), { hold: ['hall', 'yard'] });
    expect(out.continents[0].areas[0].subzones[0].rooms[0]).toMatchObject({ title: 'Hall', description: 'A hall.' });
    expect(report).toMatchObject({ held: ['hall'], titles: 0, descriptions: 0, exits: 1 }); // the yard had nothing to change
  });

  it('gives a room the map holds no text for the one the logs showed, with no history of nothing', () => {
    const bare = map();
    delete bare.continents[0].areas[0].subzones[0].rooms[1].description;
    const seen = state();
    seen.rooms.yard.descriptions = [{ text: 'A new yard.', first: '2026-05-04', last: '2026-05-04' }];
    const { map: out, report, history } = applyAudit(bare, seen);
    expect(out.continents[0].areas[0].subzones[0].rooms[1].description).toBe('A new yard.');
    expect(report.descriptions).toBe(2);
    expect(history.a.yard).toBeUndefined();
  });

  it('keeps the title a newer one replaces as an older title of the room, newest first, and drops it again when the game goes back', () => {
    const rooms = (m: MapFile) => m.continents[0].areas[0].subzones[0].rooms;
    const renamed = applyAudit(map(), state()).map;
    expect(rooms(renamed)[0].altTitles).toEqual(['Hall']);
    expect(rooms(renamed)[1].altTitles).toBeUndefined(); // the yard kept its title

    const again = state();
    again.rooms.hall.title = 'Grand Hall';
    const twice = applyAudit(renamed, again).map;
    expect(rooms(twice)[0]).toMatchObject({ title: 'Grand Hall', altTitles: ['Great Hall', 'Hall'] });

    const back = state();
    back.rooms.hall.title = 'hall';
    const returned = applyAudit(twice, back).map;
    expect(rooms(returned)[0]).toMatchObject({ title: 'hall', altTitles: ['Grand Hall', 'Great Hall'] });
    expect(validateMapFile(returned)).toMatchObject({ ok: true });
  });

  it('keeps no older title for a change of case or spacing only, and not more than a room may hold', () => {
    const rooms = (m: MapFile) => m.continents[0].areas[0].subzones[0].rooms;
    const cased = state();
    cased.rooms.hall.title = 'HALL';
    expect(rooms(applyAudit(map(), cased).map)[0]).toMatchObject({ title: 'HALL' });
    expect(rooms(applyAudit(map(), cased).map)[0].altTitles).toBeUndefined();

    const full = map();
    rooms(full)[0].altTitles = Array.from({ length: LIMITS.maxAltTitles }, (_v, i) => `Old ${i}`);
    const out = rooms(applyAudit(full, state()).map)[0];
    expect(out.altTitles).toHaveLength(LIMITS.maxAltTitles);
    expect(out.altTitles?.[0]).toBe('Hall');
    expect(out.altTitles).not.toContain(`Old ${LIMITS.maxAltTitles - 1}`);
  });

  it('keeps the map title when the audit holds none', () => {
    const seen = state();
    seen.rooms.hall.title = '';
    expect(applyAudit(map(), seen).map.continents[0].areas[0].subzones[0].rooms[0].title).toBe('Hall');
  });

  it('withholds a text or title that names someone, in the map and in the history', () => {
    const seen = state();
    seen.rooms.hall.descriptions[0].text = 'A hall where Zebediah stands.';
    const { map: out, report, history } = applyAudit(map(), seen, { names: ['Zebediah', 'ab', 'Q.x'] });
    const hall = out.continents[0].areas[0].subzones[0].rooms[0];
    expect(hall).toMatchObject({ title: 'Hall', description: 'A hall.' });
    expect(report.withheld).toEqual(['hall']);
    expect(report.exits).toBe(1); // an exit names nobody
    expect(JSON.stringify(history)).not.toContain('Zebediah');
  });
});
