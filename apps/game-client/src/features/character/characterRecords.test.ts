import { createCharacterRecords } from './characterRecords';

type Note = { text: string };
const isNote = (value: unknown): value is Note => typeof (value as Note | null)?.text === 'string';
const KEY = 'test.records';

const stored = () => JSON.parse(window.localStorage.getItem(KEY) as string).characters;
const otherTabWrote = (key: string | null) => window.dispatchEvent(new StorageEvent('storage', { key }));

let records = createCharacterRecords<Note>(KEY, isNote);

beforeEach(() => {
  window.localStorage.clear();
  records = createCharacterRecords<Note>(KEY, isNote);
});

afterEach(() => {
  records.reset();
  jest.restoreAllMocks();
});

describe('characterRecords', () => {
  it('keeps one record for each character, as the same object until it changes', () => {
    records.set('a', { text: 'one' });
    records.set('b', { text: 'two' });

    expect(records.get('a')).toEqual({ text: 'one' });
    expect(records.get('a')).toBe(records.get('a'));
    expect(records.get('c')).toBeNull();
    expect(stored()).toEqual({ a: { text: 'one' }, b: { text: 'two' } });
  });

  it('keeps what another tab saved for other characters', () => {
    records.get('a');
    window.localStorage.setItem(KEY, JSON.stringify({ characters: { b: { text: 'theirs' } } }));

    records.set('a', { text: 'mine' });

    expect(stored()).toEqual({ a: { text: 'mine' }, b: { text: 'theirs' } });
  });

  it.each([['not json'], ['{}'], ['{"characters":5}'], ['null'], ['{"characters":{"a":{"text":7}}}']])(
    'reads damaged storage (%s) as nothing',
    (raw) => {
      window.localStorage.setItem(KEY, raw);

      expect(records.get('a')).toBeNull();
    },
  );

  it('tells its listeners of a change here or in another tab, and no one after they leave', () => {
    const listener = jest.fn();
    records.set('a', { text: 'old' });
    const off = records.subscribe(listener);

    records.set('a', { text: 'new' });
    expect(listener).toHaveBeenCalledTimes(1);

    window.localStorage.setItem(KEY, JSON.stringify({ characters: { a: { text: 'theirs' } } }));
    otherTabWrote('something.else');
    expect(records.get('a')).toEqual({ text: 'new' });
    otherTabWrote(KEY);
    expect(records.get('a')).toEqual({ text: 'theirs' });
    otherTabWrote(null); // all storage cleared
    expect(listener).toHaveBeenCalledTimes(3);

    off();
    otherTabWrote(KEY);
    records.set('a', { text: 'after' });
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('goes on hearing other tabs while anyone is still listening', () => {
    const first = jest.fn();
    const second = jest.fn();
    const off = records.subscribe(first);
    records.subscribe(second);

    off();
    otherTabWrote(KEY);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('holds the record until reload when storage refuses it, warning once', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });

    records.set('a', { text: 'one' });
    records.set('a', { text: 'two' });

    expect(records.get('a')).toEqual({ text: 'two' });
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
