/**
 * The worn list in the saved equipment record.
 */
import {
  getEquipmentProfile,
  patchEqSnapshot,
  removeWornItem,
  setEqSnapshot,
  subscribeEquipment,
} from './equipment-store';
import { buildEqSnapshot } from './eq-parse';

let n = 0;
let key = '';
const worn = () => getEquipmentProfile(key).snapshot?.worn?.map((e) => `${e.rawLine}${e.dirty ? '*' : ''}`);
const captured = () => setEqSnapshot(key, buildEqSnapshot(['<worn on finger> a test ring', '<worn on finger> a test band']));

beforeEach(() => {
  window.localStorage.clear();
  key = `dsl-mud::worn${(n += 1)}`;
  jest.spyOn(console, 'debug').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

describe('the worn list', () => {
  it('is patched by a wear message and cleared of marks by the next eq', async () => {
    await captured();
    await patchEqSnapshot(key, { worn_on_head: 'a test cap' });
    expect(worn()).toEqual(['a test ring', 'a test band', 'a test cap*']);

    await captured();
    expect(worn()).toEqual(['a test ring', 'a test band']);
  });

  it('starts from the slots of a record saved before it existed', async () => {
    const old = buildEqSnapshot(['<worn on head> a test cap']);
    delete old.worn;
    await setEqSnapshot(key, old);

    await patchEqSnapshot(key, { held: 'a test stone' });

    expect(worn()).toEqual(['a test cap', 'a test stone*']);
  });

  it('starts empty when a message arrives before any eq', async () => {
    await patchEqSnapshot(key, { held: 'a test stone' });

    expect(worn()).toEqual(['a test stone*']);
  });

  it('loses one named item and tells listeners, and only when there is one', async () => {
    const listener = jest.fn();
    await removeWornItem(key, 'a test ring'); // no snapshot yet
    await captured();
    const off = subscribeEquipment(listener);

    await removeWornItem(key, 'a test crown');
    expect(listener).not.toHaveBeenCalled();
    await removeWornItem(key, 'a test ring');

    expect(worn()).toEqual(['a test band']);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });
});
