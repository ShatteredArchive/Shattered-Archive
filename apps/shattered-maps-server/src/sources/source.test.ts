import { sampleMap } from '../testing/map-fixture.js';
import { checkDeadline, checkedMap, SourceError } from './source.js';

describe('SourceError', () => {
  it.each([
    ['source-not-configured', 503],
    ['source-unreadable', 502],
    ['source-invalid', 502],
    ['source-timeout', 504],
  ] as const)('%s becomes a %i answer with that code, its message and its extras', (reason, status) => {
    const api = new SourceError(reason, 'short reason', { files: ['one.are'] }).toApiError();
    expect(api).toMatchObject({ status, code: reason, message: 'short reason', extra: { files: ['one.are'] } });
  });
});

describe('checkDeadline', () => {
  it('does nothing before the deadline and throws the timeout failure after it', () => {
    const controller = new AbortController();
    expect(() => checkDeadline(controller.signal)).not.toThrow();
    controller.abort();
    expect(() => checkDeadline(controller.signal)).toThrow(expect.objectContaining({ reason: 'source-timeout' }));
  });
});

describe('checkedMap', () => {
  it('returns a valid map that fits the cap', () => {
    expect(checkedMap(sampleMap(), 1024 * 1024)).toEqual(sampleMap());
  });

  it('refuses a map the strict reader refuses, as source-invalid, and says why', () => {
    expect(() => checkedMap({ version: 1, continents: 'x', links: [] }, 1024 * 1024)).toThrow(expect.objectContaining({ reason: 'source-invalid', message: expect.stringContaining('not valid') }));
  });

  it('refuses a valid map that has no rooms (nothing to edit)', () => {
    expect(() => checkedMap({ version: 1, continents: [], links: [] }, 1024 * 1024)).toThrow(expect.objectContaining({ reason: 'source-invalid', message: expect.stringContaining('no rooms') }));
  });

  it('refuses a valid map that is bigger than the cap (E6)', () => {
    expect(() => checkedMap(sampleMap(), 100)).toThrow(expect.objectContaining({ reason: 'source-invalid', message: expect.stringContaining('larger than') }));
  });
});
