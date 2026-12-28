/**
 * The equipment events other parts of the client listen to, and the record the changes are written to.
 */
import { act, renderHook } from '@testing-library/react';
import { DispatchEvent, ListenEvent } from '../features/event-emitter/event-dispatcher';
import {
  getEquipmentProfile,
  getEquipmentState,
  setEqSnapshot,
  setEquipmentFromEq,
} from '../features/equipment/equipment-store';
import { buildEqSnapshot } from '../features/equipment/eq-parse';
import { useEquipmentDeltas } from './useEquipmentDeltas';

const KEY = 'dsl-mud::testchar';
const seen: Array<[string, unknown]> = [];
const stops: Array<() => void> = [];

function watch(name: string) {
  stops.push(ListenEvent(name, (payload) => seen.push([name, payload]), { key: `test::${name}` }));
}

const output = (text: string) =>
  act(() => {
    DispatchEvent('shatteredarchive:raw-data', { text });
  });

beforeEach(() => {
  seen.length = 0;
  window.localStorage.clear();
  [
    'event:wield:primary',
    'event:wield:secondary',
    'event:gear:wear',
    'event:gear:wear:worn_on_head',
    'event:disarm',
    'event:gear:remove',
    'event:gear:remove:worn_on_head',
  ].forEach(watch);
});

afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
});

describe('useEquipmentDeltas', () => {
  it('takes the named one of a pair off the worn list, though the slots only remember the other', async () => {
    const key = 'dsl-mud::rings';
    await setEqSnapshot(key, buildEqSnapshot(['<worn on finger> a test ring', '<worn on finger> a test band']));
    renderHook(() => useEquipmentDeltas(key));

    await output('You stop using a test ring.\n');
    expect(getEquipmentProfile(key).snapshot?.worn?.map((e) => e.rawLine)).toEqual(['a test band']);
    await output('You wear a test loop on your left finger.\n');

    expect(getEquipmentProfile(key).snapshot?.worn?.map((e) => e.rawLine).sort()).toEqual(['a test band', 'a test loop']);
  });

  it('announces wielding and wearing, and writes them to the key it was given', async () => {
    renderHook(() => useEquipmentDeltas(KEY));

    await output('You wield a test blade.\n');
    await output('You wield a test dagger as a secondary weapon.\n');
    await output('You wear a test cap on your head.\n');

    expect(seen).toEqual([
      ['event:wield:primary', { primary: 'a test blade' }],
      ['event:wield:secondary', { secondary: 'a test dagger' }],
      ['event:gear:wear', { slot: 'worn_on_head', item: 'a test cap' }],
      ['event:gear:wear:worn_on_head', { item: 'a test cap' }],
    ]);
    expect(getEquipmentState(KEY).slots.wielded).toMatchObject({ text: 'a test blade', dirty: true });
    expect(getEquipmentState('dsl-mud').slots.wielded).toBeNull();
  });

  it('announces the removal of a worn item by its slot', async () => {
    renderHook(() => useEquipmentDeltas(KEY));
    await output('You wear a test cap on your head.\n');
    seen.length = 0;

    await output('You stop using a test cap.\n');

    expect(seen).toEqual([
      ['event:gear:remove', { slot: 'worn_on_head', item: 'a test cap' }],
      ['event:gear:remove:worn_on_head', { item: 'a test cap' }],
    ]);
  });

  it('announces a disarm with what was wielded', async () => {
    await setEquipmentFromEq(KEY, { wielded: 'a test blade' });
    renderHook(() => useEquipmentDeltas(KEY));

    await output('A test goblin DISARMS you and sends your weapon flying!\n');

    expect(seen).toEqual([['event:disarm', { wielded: 'a test blade', attacker: 'A test goblin' }]]);
    expect(getEquipmentState(KEY).slots.wielded?.text).toBe('(nothing)');
  });

  it('stops listening when it goes away', async () => {
    const { unmount } = renderHook(() => useEquipmentDeltas(KEY));
    unmount();

    await output('You wield a test blade.\n');

    expect(seen).toEqual([]);
  });
});
