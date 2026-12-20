/**
 * The one-time move of the per-server equipment record to the first character that logs in.
 */
import { installFakeIndexedDb, type FakeIndexedDbController } from '../../testing/fakeIndexedDb';

type Store = typeof import('./equipment-store');

const SERVER = 'dsl-mud';
const FIRST = 'dsl-mud::testchar';
const SECOND = 'dsl-mud::otherchar';
const MARKER = 'shatteredArchive.equipment.adopted.v1:dsl-mud';
const DB = 'shatteredArchive.equipment';

const KEYS = {
  state: 'shatteredArchive.equipment.state.v1',
  prefs: 'shatteredArchive.equipment.prefs.v1',
  profile: 'shatteredArchive.equipment.profile.v1',
};

let idb: FakeIndexedDbController;

const oldSlot = { slot: 'wielded', text: 'a test blade', updatedAt: 5, dirty: false };
const oldState = {
  connectionId: SERVER,
  slots: { wielded: oldSlot, secondary: null, shield: null, sheathed: null },
  lastEqAt: 5,
};
const oldProfile = {
  connectionId: SERVER,
  aliases: { blade: 'a test blade' },
  sets: [],
  snapshot: { updatedAt: 5, slots: {}, allLines: ['<wielded> a test blade'] },
};

function seedOldRecord(prefs = 'floating') {
  window.localStorage.setItem(KEYS.state, JSON.stringify({ [SERVER]: oldState }));
  window.localStorage.setItem(KEYS.profile, JSON.stringify({ [SERVER]: oldProfile }));
  window.localStorage.setItem(KEYS.prefs, JSON.stringify({ [SERVER]: { connectionId: SERVER, hotbarDockMode: prefs } }));
}

function load(): Store {
  let store!: Store;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    store = require('./equipment-store') as Store;
  });
  return store;
}

const stored = (key: string) => JSON.parse(window.localStorage.getItem(key) ?? '{}');

beforeEach(() => {
  window.localStorage.clear();
  idb = installFakeIndexedDb();
});

afterEach(() => {
  idb.uninstall();
  jest.restoreAllMocks();
});

describe('adoptEquipmentRecord', () => {
  it('copies state, profile and preferences to the character and leaves the old record', async () => {
    seedOldRecord();
    const store = load();

    await store.adoptEquipmentRecord(SERVER, FIRST);

    expect(store.getEquipmentState(FIRST)).toEqual({ ...oldState, connectionId: FIRST });
    expect(store.getEquipmentProfile(FIRST).aliases).toEqual({ blade: 'a test blade' });
    expect(store.getEquipmentPrefs(FIRST).hotbarDockMode).toBe('floating');
    expect(stored(KEYS.state)[SERVER]).toEqual(oldState);
    expect(stored(KEYS.profile)[SERVER]).toEqual(oldProfile);
    expect(idb.rows(DB, 'equipment_state')).toEqual([expect.objectContaining({ connectionId: FIRST })]);
    expect(window.localStorage.getItem(MARKER)).toBe(FIRST);
  });

  it('gives nothing to a second character, and writes nothing the second time', async () => {
    seedOldRecord();
    const store = load();
    await store.adoptEquipmentRecord(SERVER, FIRST);
    const write = jest.spyOn(Storage.prototype, 'setItem');

    await store.adoptEquipmentRecord(SERVER, SECOND);
    await store.adoptEquipmentRecord(SERVER, FIRST);

    expect(write).not.toHaveBeenCalled();
    expect(stored(KEYS.state)[SECOND]).toBeUndefined();
  });

  it('adopts once when two characters ask before the first copy has finished', async () => {
    seedOldRecord();
    const store = load();

    await Promise.all([store.adoptEquipmentRecord(SERVER, FIRST), store.adoptEquipmentRecord(SERVER, SECOND)]);

    expect(stored(KEYS.state)[SECOND]).toBeUndefined();
    expect(window.localStorage.getItem(MARKER)).toBe(FIRST);
  });

  it('keeps what the character already has, but fills an empty record a getter created', async () => {
    seedOldRecord('docked');
    const store = load();
    await store.setEquipmentFromEq(FIRST, { wielded: 'my own blade' });
    await store.setHotbarDockMode(FIRST, 'floating');
    store.getEquipmentProfile(FIRST); // an empty profile, as the modal would create

    await store.adoptEquipmentRecord(SERVER, FIRST);

    expect(store.getEquipmentState(FIRST).slots.wielded?.text).toBe('my own blade');
    expect(store.getEquipmentPrefs(FIRST).hotbarDockMode).toBe('floating');
    expect(store.getEquipmentProfile(FIRST).snapshot).toEqual(oldProfile.snapshot);
  });

  it('keeps a character profile that has content', async () => {
    seedOldRecord();
    const store = load();
    await store.setEqSnapshot(FIRST, { updatedAt: 9, slots: {}, allLines: ['<held> mine'] });

    await store.adoptEquipmentRecord(SERVER, FIRST);

    expect(store.getEquipmentProfile(FIRST).snapshot?.allLines).toEqual(['<held> mine']);
  });

  it('takes a record that only exists in IndexedDB', async () => {
    const first = load();
    await first.setEquipmentFromEq(SERVER, { wielded: 'a test blade' });
    window.localStorage.clear();
    const store = load();

    await store.adoptEquipmentRecord(SERVER, FIRST);

    expect(store.getEquipmentState(FIRST).slots.wielded?.text).toBe('a test blade');
  });

  it('records the adoption when there was nothing to take', async () => {
    const store = load();

    await store.adoptEquipmentRecord(SERVER, FIRST);

    expect(window.localStorage.getItem(MARKER)).toBe(FIRST);
    expect(stored(KEYS.state)[FIRST]).toBeUndefined();
  });

  it('does nothing when the marker cannot be read', async () => {
    seedOldRecord();
    const store = load();
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    await expect(store.adoptEquipmentRecord(SERVER, FIRST)).resolves.toBeUndefined();

    jest.restoreAllMocks();
    expect(stored(KEYS.state)[FIRST]).toBeUndefined();
  });

  it('leaves the old record and no marker when storage is full', async () => {
    seedOldRecord();
    const store = load();
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    idb.failNextRequest({ op: 'put' }, { name: 'QuotaExceededError' });

    await expect(store.adoptEquipmentRecord(SERVER, FIRST)).resolves.toBeUndefined();

    expect(stored(KEYS.state)[SERVER]).toEqual(oldState);
    expect(window.localStorage.getItem(MARKER)).toBeNull();
  });

  it('warns once, without any value, when only the marker cannot be written', async () => {
    seedOldRecord();
    const store = load();
    const real = Storage.prototype.setItem;
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === MARKER) throw new Error('full');
      real.call(this, key, value);
    });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await store.adoptEquipmentRecord(SERVER, FIRST);

    expect(warn.mock.calls).toEqual([['[equipment-store] could not record the adoption']]);
    expect(store.getEquipmentState(FIRST).slots.wielded?.text).toBe('a test blade');
  });
});
