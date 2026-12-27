import { dismissLegacy, legacyDocumentText, legacyFileName, LEGACY_DISMISSED_KEY, LEGACY_KEY, shouldOfferLegacy } from './legacyNotice';

/** What the retired classic editor left behind (RETIRE-01): found, offered once, never deleted. */

const storageWith = (entries: Record<string, string>) => ({
  getItem: (key: string): string | null => (key in entries ? entries[key] : null),
});
const refusing = () => ({
  getItem: (): string | null => {
    throw new Error('storage is blocked');
  },
  setItem: (): void => {
    throw new Error('storage is full');
  },
});

describe('legacyDocumentText', () => {
  it('is null when the classic editor never saved anything', () => {
    expect(legacyDocumentText(storageWith({}))).toBeNull();
  });

  it('is the stored text exactly, even when it is not valid JSON (a damaged save is still someone\'s work)', () => {
    const damaged = '{"version":1,"rooms":[{"id":"a"';
    expect(legacyDocumentText(storageWith({ [LEGACY_KEY]: damaged }))).toBe(damaged);
  });

  it('treats an empty or blank value as nothing to rescue', () => {
    expect(legacyDocumentText(storageWith({ [LEGACY_KEY]: '' }))).toBeNull();
    expect(legacyDocumentText(storageWith({ [LEGACY_KEY]: '  \n ' }))).toBeNull();
  });

  it('is null, not an error, when the browser refuses to read storage', () => {
    expect(legacyDocumentText(refusing())).toBeNull();
  });

  it('reads the real browser storage by default', () => {
    localStorage.clear();
    expect(legacyDocumentText()).toBeNull();
    localStorage.setItem(LEGACY_KEY, '{"a":1}');
    expect(legacyDocumentText()).toBe('{"a":1}');
    localStorage.clear();
  });
});

describe('shouldOfferLegacy', () => {
  it('offers a document that has not been dismissed', () => {
    expect(shouldOfferLegacy(storageWith({ [LEGACY_KEY]: '{}' }))).toBe(true);
  });

  it('offers nothing without a document, and nothing once dismissed', () => {
    expect(shouldOfferLegacy(storageWith({}))).toBe(false);
    expect(shouldOfferLegacy(storageWith({ [LEGACY_KEY]: '{}', [LEGACY_DISMISSED_KEY]: '1' }))).toBe(false);
  });

  it('offers nothing when storage cannot be read', () => {
    expect(shouldOfferLegacy(refusing())).toBe(false);
  });

  it('reads the real browser storage by default', () => {
    localStorage.clear();
    expect(shouldOfferLegacy()).toBe(false);
    localStorage.setItem(LEGACY_KEY, '{}');
    expect(shouldOfferLegacy()).toBe(true);
    localStorage.clear();
  });
});

describe('dismissLegacy', () => {
  it('writes only the flag, and leaves the document where it is (E23)', () => {
    localStorage.clear();
    localStorage.setItem(LEGACY_KEY, '{"keep":"me"}');
    dismissLegacy();
    expect(localStorage.getItem(LEGACY_DISMISSED_KEY)).toBe('1');
    expect(localStorage.getItem(LEGACY_KEY)).toBe('{"keep":"me"}');
    expect(shouldOfferLegacy()).toBe(false);
    localStorage.clear();
  });

  it('does not throw when storage is full', () => {
    expect(() => dismissLegacy(refusing())).not.toThrow();
  });
});

describe('legacyFileName', () => {
  it('carries the date, so two downloads do not overwrite each other', () => {
    expect(legacyFileName('2026-12-25')).toBe('classic-map-document-2026-12-25.json');
  });
});
