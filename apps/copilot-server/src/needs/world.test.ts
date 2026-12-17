import { addArea, type SimulacrumIndex } from '../suggest/simulacrumLookup';
import { needsWorld } from './world';

const exit = (door: number, toVnum: number, locks = 0) => ({ door, toVnum, locks });
const room = (vnum: number, name: string, exits: unknown[]) => ({ vnum, name, exits });
const mob = (vnum: number, act = 0) => ({ vnum, name: 'x', shortDescr: 'a mob', level: 1, act });
const object = (vnum: number, name: string, shortDescr: string, itemType: string) => ({ vnum, name, shortDescr, itemType, cost: 1 });
const reset = (command: string, arg1: number, arg3 = 0) => ({ command, arg1, arg3 });

const AGGRESSIVE = 1 << 5;

/** Camp(1) -e- Trail(2) -e- Den(3, aggressive) ; Camp -n- Forge(4) ; Forge -e- Spring(5, fountain) ; Trail -s- Locked(6, shop behind a door) */
function index(): SimulacrumIndex {
  const data: SimulacrumIndex = { mobs: new Map(), objects: new Map(), rooms: new Map() };
  addArea(data, 'camp.are', {
    sections: [
      {
        kind: 'rooms',
        rooms: [
          room(1, '{RThe Camp{x', [exit(1, 2), exit(0, 4), exit(5, 999), exit(42, 2)]),
          room(2, 'A Trail', [exit(3, 1), exit(1, 3), exit(2, 6, 1)]),
          room(3, 'The Den', [exit(3, 2), exit(0, 7)]),
          room(4, 'The Forge', [exit(2, 1), exit(1, 5)]),
          room(5, 'The Spring', [exit(3, 4)]),
          room(6, 'The Vault', [exit(0, 2)]),
          room(7, 'The Lair', [exit(2, 3)]),
        ],
      },
      { kind: 'mobiles', mobiles: [mob(10), mob(11, AGGRESSIVE), mob(12), mob(13)] },
      {
        kind: 'objects',
        objects: [
          object(20, 'bread loaf', '{ya loaf of bread{x', 'food'),
          object(21, 'skin water', 'a water skin', 'drink'),
          object(22, 'fountain', 'a fountain', 'fountain'),
          object(23, 'lantern', 'a lantern', 'light'),
          object(24, '', 'a nameless crumb', 'food'),
        ],
      },
      { kind: 'shops', shops: [{ keeper: 10 }, { keeper: 12 }, { keeper: 13 }] },
      {
        kind: 'resets',
        resets: [
          reset('M', 10, 1), reset('G', 20), reset('G', 23), reset('G', 24),
          reset('M', 11, 3),
          reset('M', 12, 6), reset('G', 20),
          reset('M', 13, 7), reset('G', 21),
          reset('O', 22, 5),
        ],
      },
    ],
  });
  return data;
}

describe('needsWorld', () => {
  it('knows an item by the name the game shows, when it is food or drink', () => {
    const world = needsWorld(index(), 'The Camp', ['N', 'E']);
    expect(world.item('a loaf of bread')).toEqual({ name: 'a loaf of bread', keyword: 'bread', kind: 'food' });
    expect(world.item('a water skin')).toEqual({ name: 'a water skin', keyword: 'skin', kind: 'drink' });
    expect(world.item('a lantern')).toBeUndefined();
    expect(world.item('a nameless crumb')).toBeUndefined();
    expect(world.item('a pony')).toBeUndefined();
  });

  it('matches the room by name and shown exits, with the colour codes of the area file left out', () => {
    expect(needsWorld(index(), 'The Camp', ['N', 'E']).sellsHere.map((p) => p.keyword)).toEqual(['bread']);
    expect(needsWorld(index(), 'The Camp', ['W']).sellsHere).toEqual([]);
    expect(needsWorld(index(), 'Nowhere', []).sellsHere).toEqual([]);
    expect(needsWorld(index(), 'The Camp', ['N']).fountainHere).toBe(false);
    expect(needsWorld(index(), 'The Spring', ['W']).fountainHere).toBe(true);
    expect(needsWorld(index(), 'Nowhere', []).fountainHere).toBe(false);
  });

  it('takes the first step to the nearest fountain or shop', () => {
    const camp = needsWorld(index(), 'The Camp', ['N', 'E']);
    expect(camp.toward('drink', { shops: false, skip: [] })).toBe('n');
    // the only food shop that is not the camp's own is behind a door
    expect(camp.toward('food', { shops: true, skip: ['The Camp'] })).toBeUndefined();
    expect(needsWorld(index(), 'A Trail', ['W', 'E']).toward('food', { shops: true, skip: [] })).toBe('w');
  });

  it('walks around an aggressive creature, but not when it guards the goal itself', () => {
    const data = index();
    const trail = needsWorld(data, 'A Trail', ['W', 'E']);
    // the water skin shop lies beyond the den: not passed through
    expect(trail.toward('drink', { shops: true, skip: ['The Spring'] })).toBeUndefined();
    data.mobs.get(11)!.shop = true;
    data.objects.get(21)!.carriedBy.push(11);
    expect(needsWorld(data, 'A Trail', ['W', 'E']).toward('drink', { shops: true, skip: ['The Spring'] })).toBe('e');
  });

  it('counts as here only what every room of the name has', () => {
    const data = index();
    data.rooms.set(8, { vnum: 8, name: 'The Spring', area: 'camp', exits: [{ door: 3, to: 4, closed: false }] });
    data.rooms.set(9, { vnum: 9, name: 'The Camp', area: 'camp', exits: [{ door: 0, to: 4, closed: false }, { door: 1, to: 2, closed: false }] });
    expect(needsWorld(data, 'The Spring', ['W']).fountainHere).toBe(false);
    expect(needsWorld(data, 'The Camp', ['N', 'E']).sellsHere).toEqual([]);
  });
});
