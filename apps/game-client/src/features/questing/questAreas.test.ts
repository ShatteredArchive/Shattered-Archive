import { HOME_PATHS } from './questHomes';
import { QUEST_AREAS } from './questAreas';

describe('the built-in quest areas', () => {
  it('each start from a path key a home has, and hold lists of commands', () => {
    const startPoints = Object.keys(HOME_PATHS.wargar);
    expect(Object.keys(QUEST_AREAS).length).toBeGreaterThan(0);
    for (const [name, area] of Object.entries(QUEST_AREAS)) {
      expect(name).toBe(name.toLowerCase());
      expect(startPoints).toContain(area.start_point);
      expect(Array.isArray(area.start_to_area)).toBe(true);
      expect(Object.keys(area.walk_paths).length).toBeGreaterThan(0);
      for (const steps of Object.values(area.walk_paths)) {
        expect(Array.isArray(steps)).toBe(true);
        expect(steps.every((step) => typeof step === 'string' && step.length > 0)).toBe(true);
      }
    }
  });

  it('keeps Gahboom Hill, the area the walk logs were checked against', () => {
    expect(QUEST_AREAS['gahboom hill']).toBeDefined();
    expect(QUEST_AREAS['gahboom hill'].start_point).toBe('justice_bind');
  });
});
