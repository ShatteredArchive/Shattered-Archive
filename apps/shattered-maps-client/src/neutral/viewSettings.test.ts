import { DEFAULT_VIEW, FINDER_MODES, FLOORS_MODES, GHOSTS_BY_MODE, VIEW_KEY, loadView, saveView } from './viewSettings';

/** A storage that keeps its values in a map, with switches to refuse. */
function memory(initial: Record<string, string> = {}, refuse: { read?: boolean; write?: boolean } = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string): string | null => {
      if (refuse.read) throw new Error('denied');
      return data.get(key) ?? null;
    },
    setItem: (key: string, value: string): void => {
      if (refuse.write) throw new Error('quota');
      data.set(key, value);
    },
    removeItem: (key: string): void => {
      if (refuse.write) throw new Error('denied');
      data.delete(key);
    },
  };
}

const DEFAULTS = { floors: 'near', finder: 'list' };

describe('the view settings', () => {
  it('asks the renderer for no, two and eight other floors', () => {
    expect(FLOORS_MODES).toEqual(['this', 'near', 'all']);
    expect(GHOSTS_BY_MODE).toEqual({ this: 0, near: 2, all: 8 });
    expect(DEFAULT_VIEW.floors).toBe('near');
  });

  it('shows the areas as a list until the visitor chooses the picture', () => {
    expect(FINDER_MODES).toEqual(['list', 'map']);
    expect(DEFAULT_VIEW.finder).toBe('list');
  });

  it('reads the default when nothing is stored', () => {
    expect(loadView(memory())).toEqual(DEFAULTS);
  });

  it('reads a stored choice', () => {
    expect(loadView(memory({ [VIEW_KEY]: '{"floors":"all"}' }))).toEqual({ ...DEFAULTS, floors: 'all' });
    expect(loadView(memory({ [VIEW_KEY]: '{"floors":"this"}' }))).toEqual({ ...DEFAULTS, floors: 'this' });
    expect(loadView(memory({ [VIEW_KEY]: '{"finder":"map"}' }))).toEqual({ ...DEFAULTS, finder: 'map' });
    expect(loadView(memory({ [VIEW_KEY]: '{"floors":"all","finder":"map"}' }))).toEqual({ floors: 'all', finder: 'map' });
  });

  it.each([
    ['not json', '{oops'],
    ['an unknown floors value', '{"floors":"every"}'],
    ['a number', '{"floors":2}'],
    ['a null', '{"floors":null}'],
    ['the wrong case', '{"floors":"ALL"}'],
    ['an unknown finder value', '{"finder":"grid"}'],
    ['a finder number', '{"finder":1}'],
    ['the wrong case of finder', '{"finder":"MAP"}'],
    ['an array', '["all"]'],
    ['a string', '"all"'],
    ['null', 'null'],
    ['no known key', '{"other":1}'],
  ])('reads the default for %s', (_name, raw) => {
    expect(loadView(memory({ [VIEW_KEY]: raw }))).toEqual(DEFAULTS);
  });

  it('keeps the good choice when the other one is bad', () => {
    expect(loadView(memory({ [VIEW_KEY]: '{"floors":"every","finder":"map"}' }))).toEqual({ floors: 'near', finder: 'map' });
    expect(loadView(memory({ [VIEW_KEY]: '{"floors":"all","finder":"grid"}' }))).toEqual({ floors: 'all', finder: 'list' });
  });

  it('reads the default, without throwing, when the browser refuses the read', () => {
    expect(loadView(memory({ [VIEW_KEY]: '{"floors":"all"}' }, { read: true }))).toEqual(DEFAULTS);
  });

  it('writes only a value that differs from the default', () => {
    const storage = memory();
    expect(saveView({ floors: 'all' }, storage)).toEqual({ view: { ...DEFAULTS, floors: 'all' }, kept: true });
    expect(storage.data.get(VIEW_KEY)).toBe('{"floors":"all"}');
    saveView({ floors: 'this' }, storage);
    expect(storage.data.get(VIEW_KEY)).toBe('{"floors":"this"}');
  });

  it('writes the finder only when the picture is chosen, and removes it when the list is chosen back (E29)', () => {
    const storage = memory();
    expect(saveView({ finder: 'map' }, storage)).toEqual({ view: { ...DEFAULTS, finder: 'map' }, kept: true });
    expect(storage.data.get(VIEW_KEY)).toBe('{"finder":"map"}');
    saveView({ finder: 'list' }, storage);
    expect(storage.data.has(VIEW_KEY)).toBe(false);
  });

  it('reading never writes: opening the page leaves nothing stored (E29)', () => {
    const storage = memory();
    loadView(storage);
    expect(storage.data.size).toBe(0);
  });

  it('writes nothing for the default and removes a choice that is chosen back', () => {
    const storage = memory();
    saveView({ floors: 'near' }, storage);
    expect(storage.data.has(VIEW_KEY)).toBe(false);
    saveView({ floors: 'all' }, storage);
    expect(storage.data.has(VIEW_KEY)).toBe(true);
    saveView({ floors: 'near' }, storage);
    expect(storage.data.has(VIEW_KEY)).toBe(false);
  });

  it('a change is laid over what is stored now, so one part of the page does not undo the other', () => {
    const storage = memory();
    saveView({ finder: 'map' }, storage); // the finder is chosen first
    const afterFloors = saveView({ floors: 'all' }, storage); // then a floors choice from a copy that never saw it
    expect(afterFloors.view).toEqual({ floors: 'all', finder: 'map' });
    expect(JSON.parse(storage.data.get(VIEW_KEY) as string)).toEqual({ floors: 'all', finder: 'map' });
    saveView({ floors: 'near' }, storage);
    expect(storage.data.get(VIEW_KEY)).toBe('{"finder":"map"}');
  });

  it('follows a changed default for someone who never chose (the stored record is absent, not a copy of the default)', () => {
    const storage = memory();
    saveView(loadView(storage), storage); // opened and left alone
    expect(storage.data.size).toBe(0);
  });

  it('a value of the wrong type is not stored and the current choice stays', () => {
    const storage = memory();
    const result = saveView({ floors: 'sideways' as never, finder: 'grid' as never }, storage);
    expect(result.view).toEqual(DEFAULTS);
    expect(storage.data.size).toBe(0);
    saveView({ floors: 'all' }, storage);
    expect(saveView({ floors: 'sideways' as never }, storage).view.floors).toBe('all');
  });

  it('runs with the choice and says it was not kept when the browser refuses the write', () => {
    expect(saveView({ floors: 'all' }, memory({}, { write: true }))).toEqual({ view: { ...DEFAULTS, floors: 'all' }, kept: false });
    expect(saveView({ floors: 'near' }, memory({}, { write: true }))).toEqual({ view: DEFAULTS, kept: false });
    expect(saveView({ finder: 'map' }, memory({}, { write: true }))).toEqual({ view: { ...DEFAULTS, finder: 'map' }, kept: false });
  });

  it('the running value is what a reload reads', () => {
    const storage = memory();
    for (const floors of FLOORS_MODES) {
      const { view } = saveView({ floors }, storage);
      expect(loadView(storage)).toEqual(view);
    }
    for (const finder of FINDER_MODES) {
      const { view } = saveView({ finder }, storage);
      expect(loadView(storage)).toEqual(view);
    }
  });
});
