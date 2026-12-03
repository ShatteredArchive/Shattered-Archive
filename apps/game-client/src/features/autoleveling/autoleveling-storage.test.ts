// apps/game-client/src/features/autoleveling/autoleveling-storage.test.ts
//
// The saved run configuration keeps the run mode the player chose, Auto assist included (SETTINGS-04, RUNLOOP-12): a mode the loader did not know would
// come back as the default and the run would walk a route the player never asked for.

// the debug switch reads `import.meta`, which Jest cannot load (see autoleveling-debug.ts): replaced here, as the hook's tests do
jest.mock('./autoleveling-debug', () => ({ isAutoLevelingDebugEnabled: () => false }));

import { createDefaultAutoLevelConfig } from './autoleveling-defaults';
import { loadAutoLevelConfig, resetAutoLevelConfig, saveAutoLevelConfig } from './autoleveling-storage';
import type { AutoLevelMode } from './autoleveling-types';

beforeEach(() => localStorage.clear());

describe('the saved configuration and its run mode', () => {
  it.each<AutoLevelMode>(['auto_level', 'dry_run', 'sightsee', 'auto_assist'])('keeps %s through a save and a load, with the rest of the configuration', (mode) => {
    const cfg = { ...createDefaultAutoLevelConfig(), mode };
    cfg.init = { ...cfg.init, trainingPath: 'n;e', areaName: 'Some Area', targets: [{ cleanName: 'goblin', name: 'goblin', lookName: 'A goblin is here.', keywords: ['goblin'] }] };
    cfg.steps = { ...cfg.steps, fight: { ...cfg.steps.fight, exec: [{ kind: 'send', cmd: 'bash' }] } };

    saveAutoLevelConfig('conn-a', cfg);
    const back = loadAutoLevelConfig('conn-a');

    expect(back.mode).toBe(mode);
    expect(back.init.trainingPath).toBe('n;e');
    expect(back.init.targets.map((t) => t.cleanName)).toEqual(['goblin']);
    expect(back.steps.fight.exec).toEqual([{ kind: 'send', cmd: 'bash' }]);
  });

  it('gives the default configuration when nothing is stored, and for a stored value that is not an object', () => {
    expect(loadAutoLevelConfig('conn-b').mode).toBe(createDefaultAutoLevelConfig().mode);
    localStorage.setItem('autoleveling-config-v3:conn-b', '"nonsense"');
    expect(loadAutoLevelConfig('conn-b').mode).toBe(createDefaultAutoLevelConfig().mode);
  });

  it('a reset writes the default over a saved Auto assist configuration', () => {
    saveAutoLevelConfig('conn-c', { ...createDefaultAutoLevelConfig(), mode: 'auto_assist' });
    resetAutoLevelConfig('conn-c');
    expect(loadAutoLevelConfig('conn-c').mode).toBe(createDefaultAutoLevelConfig().mode);
  });
});
