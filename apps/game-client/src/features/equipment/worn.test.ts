import type { EquipmentSnapshot, WornEntry } from './equipment-types';
import { patchWorn, withoutItem, wornItems } from './worn';

const entry = (slot: WornEntry['slot'], rawLine: string, dirty = false): WornEntry => ({ slot, rawLine, updatedAt: 1, dirty });
const lines = (worn: WornEntry[]) => worn.map((e) => `${e.slot}:${e.rawLine}${e.dirty ? '*' : ''}`);
const ringA = entry('worn_on_finger', 'a test ring');
const ringB = entry('worn_on_finger', '(Glowing) a test band');
const cap = entry('worn_on_head', 'a test cap');

describe('wornItems', () => {
  it('reads an older snapshot from its slots', () => {
    const old: EquipmentSnapshot = {
      updatedAt: 1,
      allLines: [],
      slots: { worn_on_head: { slot: 'worn_on_head', rawLine: 'a test cap', updatedAt: 1 } },
    };

    expect(wornItems(old)).toEqual([cap]);
    expect(wornItems({ ...old, worn: [ringA] })).toEqual([ringA]);
    expect(wornItems({ updatedAt: 1, allLines: [] } as unknown as EquipmentSnapshot)).toEqual([]);
  });
});

describe('patchWorn', () => {
  it('replaces what a single slot held, in its place', () => {
    expect(lines(patchWorn([cap, ringA], { worn_on_head: 'a test helm' }, 2))).toEqual([
      'worn_on_head:a test helm*',
      'worn_on_finger:a test ring',
    ]);
  });

  it('empties a single slot, and fills an empty one', () => {
    const emptied = patchWorn([cap, ringA], { worn_on_head: null }, 2);

    expect(lines(emptied)).toEqual(['worn_on_finger:a test ring']);
    expect(lines(patchWorn(emptied, { held: 'a test stone' }, 2))).toEqual([
      'worn_on_finger:a test ring',
      'held:a test stone*',
    ]);
  });

  it('keeps two of a paired slot, dropping the older when a third arrives', () => {
    const two = patchWorn([ringA], { worn_on_finger: 'a test loop' }, 2);
    expect(lines(two)).toEqual(['worn_on_finger:a test loop*', 'worn_on_finger:a test ring']);

    expect(patchWorn([ringA, ringB], { worn_on_finger: 'a test loop' }, 2).map((e) => e.rawLine).sort()).toEqual([
      '(Glowing) a test band',
      'a test loop',
    ]);
  });

  it('leaves a paired slot alone when it is emptied, since either could have come off', () => {
    expect(patchWorn([ringA, ringB], { worn_on_finger: null }, 2)).toEqual([ringA, ringB]);
  });
});

describe('withoutItem', () => {
  it('takes off one item by name, ignoring flags and case', () => {
    expect(withoutItem([ringA, ringB, cap], 'A Test Band')).toEqual([ringA, cap]);
    expect(withoutItem([ringA, ringA], 'a test ring')).toEqual([ringA]);
  });

  it('returns the same list when nothing of the name is worn', () => {
    const worn = [ringA];

    expect(withoutItem(worn, 'a test crown')).toBe(worn);
  });
});
