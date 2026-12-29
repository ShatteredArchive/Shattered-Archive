import { goldenShared } from '../../testing/serviceFakes';
import { LEGACY_DRAFT_KEY, LEGACY_HIDDEN_KEY, clearDraft, draftFileName, draftFileText, draftKey, draftMap, hideLegacyDraft, offerDraft, readDraft, readLegacyDraft, writeDraft, type Draft, type PatchDraft, type WholeDraft } from './draft';
import { diffMap } from './mapPatch';
import { cloneJson } from '@shatteredarchive/shattered-maps-core';
import { WORLD_IDS } from './serviceClient';

/** Unsaved work kept in this browser while on the editor host (D8, E22), one draft per world (E10, E12, SETTINGS-11). */

const draft = (baseRevision = 3, world: Draft['world'] = 'dsl'): WholeDraft => {
  const s = goldenShared();
  return { version: 1, world, baseRevision, at: '2026-12-25T10:00:00.000Z', map: s.map, log: s.log, arranged: s.arranged };
};
/** The one-world editor's draft: the same document without a world, under the old key. */
const legacyText = (baseRevision = 2): string => {
  const old: Record<string, unknown> = { ...draft(baseRevision) };
  delete old.world;
  return JSON.stringify(old);
};
const DSL_KEY = draftKey('dsl');

beforeEach(() => localStorage.clear());

describe('where a draft is kept', () => {
  it('has a key of its own for each world, built on the old key, and no two are alike', () => {
    expect(draftKey('dsl')).toBe('shatteredmaps.service.draft.dsl');
    expect(draftKey('sandbox')).toBe('shatteredmaps.service.draft.sandbox');
    expect(new Set([LEGACY_DRAFT_KEY, LEGACY_HIDDEN_KEY, ...WORLD_IDS.map(draftKey)]).size).toBe(WORLD_IDS.length + 2);
  });
});

describe('keeping and reading a draft', () => {
  it('writes the draft under its world’s key and reads the same work back', () => {
    expect(writeDraft(draft(), localStorage)).toBe(true);
    expect(localStorage.getItem(DSL_KEY)).not.toBeNull();
    expect(localStorage.getItem(draftKey('sandbox'))).toBeNull();
    const back = readDraft('dsl', localStorage);
    expect(back?.baseRevision).toBe(3);
    expect(back?.world).toBe('dsl');
    expect(back && draftMap(back, null)?.continents.map((c) => c.id)).toEqual(draft().map.continents.map((c) => c.id));
  });

  it('keeps the two worlds’ drafts apart: writing, reading and clearing one never touches the other (E10)', () => {
    writeDraft(draft(3, 'dsl'), localStorage);
    writeDraft(draft(7, 'sandbox'), localStorage);
    expect(readDraft('dsl', localStorage)?.baseRevision).toBe(3);
    expect(readDraft('sandbox', localStorage)?.baseRevision).toBe(7);
    clearDraft('dsl', localStorage);
    expect(readDraft('dsl', localStorage)).toBeNull();
    expect(readDraft('sandbox', localStorage)?.baseRevision).toBe(7);
  });

  it('refuses a draft that sits under one world’s key but names the other, or none (SETTINGS-11)', () => {
    localStorage.setItem(draftKey('sandbox'), JSON.stringify(draft(3, 'dsl')));
    expect(readDraft('sandbox', localStorage)).toBeNull();
    localStorage.setItem(draftKey('dsl'), legacyText());
    expect(readDraft('dsl', localStorage)).toBeNull();
  });

  it('is null when there is no draft', () => {
    expect(readDraft('dsl', localStorage)).toBeNull();
  });

  it.each([
    ['text that is not JSON', '{nope'],
    ['JSON that is not a draft', '[1,2]'],
    ['an unknown version', JSON.stringify({ ...draft(), version: 99 })],
    ['a changes draft without its changes', JSON.stringify({ ...draft(), version: 2, map: undefined })],
    ['a changes draft whose lists are not lists', JSON.stringify({ ...draft(), version: 2, map: undefined, patch: { continents: 1, areas: [], subzones: [], rooms: [], links: [], typedLinks: [] } })],
    ['a changes draft whose changes are not an object', JSON.stringify({ ...draft(), version: 2, map: undefined, patch: 'x' })],
    ['a changes draft whose stamp is not text', JSON.stringify({ ...draft(), version: 2, map: undefined, patch: { continents: [], areas: [], subzones: [], rooms: [], links: [], typedLinks: [], generatedAt: 5 } })],
    ['a negative revision', JSON.stringify({ ...draft(), baseRevision: -1 })],
    ['a missing time', JSON.stringify({ ...draft(), at: undefined })],
    ['JSON null', 'null'],
    ['a map that does not validate', JSON.stringify({ ...draft(), map: { version: 99 } })],
  ])('ignores a damaged draft (%s) instead of failing', (_name, text) => {
    localStorage.setItem(DSL_KEY, text);
    expect(readDraft('dsl', localStorage)).toBeNull();
  });

  it('tells the caller when the browser will not keep it, and never throws when it cannot read or clear', () => {
    const full = { setItem: () => { throw new DOMException('full', 'QuotaExceededError'); } };
    expect(writeDraft(draft(), full)).toBe(false);
    expect(readDraft('dsl', { getItem: () => { throw new Error('blocked'); } })).toBeNull();
    expect(() => clearDraft('dsl', { removeItem: () => { throw new Error('blocked'); } })).not.toThrow();
  });

  it('uses the browser’s own storage when none is given', () => {
    expect(writeDraft(draft())).toBe(true);
    expect(readDraft('dsl')?.baseRevision).toBe(3);
    clearDraft('dsl');
    expect(readDraft('dsl')).toBeNull();
  });

  it('clears the draft', () => {
    writeDraft(draft(), localStorage);
    clearDraft('dsl', localStorage);
    expect(localStorage.getItem(DSL_KEY)).toBeNull();
  });
});

describe('the draft the one-world editor left behind (E12)', () => {
  it('is found under the old key, without a world, and is never read as any world’s draft', () => {
    localStorage.setItem(LEGACY_DRAFT_KEY, legacyText(2));
    expect(readLegacyDraft(localStorage)?.baseRevision).toBe(2);
    expect(readLegacyDraft(localStorage)).not.toHaveProperty('world');
    for (const world of WORLD_IDS) expect(readDraft(world, localStorage)).toBeNull();
  });

  it('is none when there is nothing, when it is damaged, and when the browser will not say', () => {
    expect(readLegacyDraft(localStorage)).toBeNull();
    expect(readLegacyDraft()).toBeNull(); // the browser's own storage when none is given
    localStorage.setItem(LEGACY_DRAFT_KEY, '{nope');
    expect(readLegacyDraft(localStorage)).toBeNull();
    expect(readLegacyDraft({ getItem: () => { throw new Error('blocked'); } })).toBeNull();
  });

  it('is not offered again once hidden, and hiding never removes it', () => {
    localStorage.setItem(LEGACY_DRAFT_KEY, legacyText());
    hideLegacyDraft(localStorage);
    expect(readLegacyDraft(localStorage)).toBeNull();
    expect(localStorage.getItem(LEGACY_DRAFT_KEY)).toBe(legacyText());
    expect(localStorage.getItem(LEGACY_HIDDEN_KEY)).not.toBeNull();
  });

  it('is never removed by writing or clearing a world’s draft', () => {
    localStorage.setItem(LEGACY_DRAFT_KEY, legacyText());
    for (const world of WORLD_IDS) {
      writeDraft(draft(3, world), localStorage);
      clearDraft(world, localStorage);
    }
    expect(localStorage.getItem(LEGACY_DRAFT_KEY)).toBe(legacyText());
  });

  it('shows it again rather than failing when the browser will not store the "hidden" mark', () => {
    expect(() => hideLegacyDraft({ setItem: () => { throw new DOMException('full', 'QuotaExceededError'); } })).not.toThrow();
    hideLegacyDraft();
    expect(localStorage.getItem(LEGACY_HIDDEN_KEY)).not.toBeNull();
  });
});

describe('what to offer next to the shared map', () => {
  it('offers nothing without a draft, a restore for a draft of the current revision, and download-only for an older one', () => {
    expect(offerDraft(null, 3)).toBeNull();
    expect(offerDraft(draft(3), 3)).toMatchObject({ stale: false });
    expect(offerDraft(draft(2), 3)).toMatchObject({ stale: true });
  });

  it('downloads the draft as an ordinary map file under a dated name, with the world when it is known', () => {
    expect(draftFileName('2026-12-25')).toBe('map-editor-draft-2026-12-25.json');
    expect(draftFileName('2026-12-25', 'sandbox')).toBe('map-editor-draft-sandbox-2026-12-25.json');
    expect(JSON.parse(draftFileText(draft(), null)).version).toBe(1);
    expect(JSON.parse(draftFileText(draft(), null)).continents).toBeDefined();
  });
});

describe('a draft of the changes only (the map is too large for the browser to keep whole)', () => {
  const shared = (): ReturnType<typeof goldenShared>['map'] => goldenShared().map;
  const edited = (): ReturnType<typeof goldenShared>['map'] => {
    const m = cloneJson(shared());
    m.continents[0].areas[0].subzones[0].rooms[0].coords = { x: 31, y: 32 };
    return m;
  };
  const changes = (revision = 3): PatchDraft => {
    const diff = diffMap(shared(), edited());
    if (!diff.ok) throw new Error('expected a patch');
    const s = goldenShared();
    return { version: 2, world: 'dsl', baseRevision: revision, at: '2026-12-26T10:00:00.000Z', patch: diff.patch, log: s.log, arranged: s.arranged };
  };

  it('is written, read back, and stands for the edited map once put on the map it was made from', () => {
    expect(writeDraft(changes(), localStorage)).toBe(true);
    const back = readDraft('dsl', localStorage);
    expect(back?.version).toBe(2);
    expect(back && draftMap(back, shared())).toEqual(edited());
  });

  it('is far smaller than the map it stands for', () => {
    expect(JSON.stringify(changes()).length).toBeLessThan(JSON.stringify(edited()).length);
  });

  it('has no map without the copy it was made from, nor on a map it does not fit', () => {
    expect(draftMap(changes(), null)).toBeNull();
    const patch = changes();
    patch.patch.rooms[0] = { subzoneId: 's-missing', room: { ...patch.patch.rooms[0].room, id: 'r-new-nowhere' } };
    expect(draftMap(patch, shared())).toBeNull();
  });

  it('has no map when the changes make a map that does not validate', () => {
    const patch = changes();
    patch.patch.rooms[0] = { ...patch.patch.rooms[0], room: { ...patch.patch.rooms[0].room, exits: { n: 'l-does-not-exist' } } };
    expect(draftMap(patch, shared())).toBeNull();
  });

  it('is never the one-world editor’s old draft', () => {
    localStorage.setItem(LEGACY_DRAFT_KEY, JSON.stringify({ ...changes(), world: undefined }));
    expect(readLegacyDraft(localStorage)).toBeNull();
  });

  it('is downloaded as an ordinary map file on its own revision, and as the changes themselves on another', () => {
    expect(JSON.parse(draftFileText(changes(), shared())).version).toBe(1);
    expect(JSON.parse(draftFileText(changes(), shared())).continents).toBeDefined();
    const loose = JSON.parse(draftFileText(changes(), null));
    expect(loose.patch.rooms).toHaveLength(1);
    expect(loose).toMatchObject({ world: 'dsl', baseRevision: 3 });
  });

  it('is offered for restoring on its own revision and for download only on another', () => {
    expect(offerDraft(changes(3), 3)).toMatchObject({ stale: false });
    expect(offerDraft(changes(2), 3)).toMatchObject({ stale: true });
  });
});

describe('a changes draft and removals (versions 2 and 3)', () => {
  const stored = (version: number, patch: object): string =>
    JSON.stringify({ version, world: 'dsl', baseRevision: 3, at: '2026-12-28T10:00:00.000Z', patch: { continents: [], areas: [], subzones: [], rooms: [], links: [], typedLinks: [], ...patch }, log: { version: 1, decisions: [] }, arranged: { continents: {}, areas: {}, rooms: {} } });
  const read = (text: string) => readDraft('dsl', { getItem: () => text });

  it('reads an old draft as removing nothing, and a new one with what it removes', () => {
    expect(read(stored(2, {}))).toMatchObject({ version: 2, patch: { removed: [] } });
    expect(read(stored(3, { removed: [{ kind: 'room', id: 'r-gate' }] }))).toMatchObject({ version: 3, patch: { removed: [{ kind: 'room', id: 'r-gate' }] } });
  });

  it('refuses one whose removals are not a list', () => {
    expect(read(stored(3, { removed: 'r-gate' }))).toBeNull();
  });
});
