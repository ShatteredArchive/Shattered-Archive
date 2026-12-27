// apps/game-client/src/features/worldmap/route/connection.test.ts

import { isMeteredConnection } from './connection';

describe('a metered connection', () => {
  it('is one with the data saver on', () => {
    expect(isMeteredConnection({ connection: { saveData: true, type: 'wifi' } })).toBe(true);
  });

  it('is a mobile network, or one as slow as 2g', () => {
    expect(isMeteredConnection({ connection: { type: 'cellular' } })).toBe(true);
    expect(isMeteredConnection({ connection: { effectiveType: '2g' } })).toBe(true);
    expect(isMeteredConnection({ connection: { effectiveType: 'slow-2g' } })).toBe(true);
  });

  it('is not wifi, ethernet or a fast network with the data saver off', () => {
    expect(isMeteredConnection({ connection: { saveData: false, type: 'wifi', effectiveType: '4g' } })).toBe(false);
    expect(isMeteredConnection({ connection: { type: 'ethernet' } })).toBe(false);
  });

  it('is not assumed where the browser says nothing', () => {
    expect(isMeteredConnection({})).toBe(false);
    expect(isMeteredConnection(undefined)).toBe(false);
  });

  it('reads the browser it runs in by default', () => {
    expect(typeof isMeteredConnection()).toBe('boolean');
  });
});
