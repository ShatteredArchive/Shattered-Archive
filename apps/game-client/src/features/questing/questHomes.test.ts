import { HOME_LABELS, HOME_PATHS, HOME_SHORTCUTS, type CharacterPaths, type HomeKey } from './questHomes';

const HOMES: HomeKey[] = ['wargar', 'thaxanos', 'shadow', 'darkonin', 'verm'];
const PATH_KEYS: Array<keyof CharacterPaths> = [
  'quest_master',
  'to_quest_master',
  'to_resting_room',
  'rest_command',
  'justice_bind',
  'icewall_port',
  'alth_port',
  'alth_arena',
  'vault',
  'tropica_port',
  'succubus',
  'gem_merchant',
];
const MOVE = /^(n|e|s|w|u|d|ne|nw|se|sw)$/;
// Every `open` step in the paths today names the full direction word.
const OPEN = /^open (north|east|south|west|up|down)$/;

describe('the five homes', () => {
  it('are the five the quest bot knows, each with a label', () => {
    expect(Object.keys(HOME_PATHS).sort()).toEqual([...HOMES].sort());
    expect(HOME_LABELS).toEqual({
      wargar: 'Wargar',
      thaxanos: 'Thaxanos',
      shadow: 'Shadow',
      darkonin: 'Darkonin',
      verm: 'Verminasia',
    });
  });

  it.each(HOMES)('%s has every path key, each a list of single commands', (home) => {
    for (const key of PATH_KEYS) {
      const steps = HOME_PATHS[home][key];
      expect(Array.isArray(steps)).toBe(true);
      for (const step of steps) {
        expect(typeof step).toBe('string');
        expect(step.trim()).not.toBe('');
        // one command per entry: a ';' or a line break would send two
        expect(step).not.toMatch(/[;\n\r]/);
      }
    }
    expect(Object.keys(HOME_PATHS[home]).sort()).toEqual([...PATH_KEYS].sort());
  });

  it.each(HOMES)('%s walks from recall to the quest master by moves and `open <direction>` only', (home) => {
    const steps = HOME_PATHS[home].quest_master;
    expect(steps.length).toBeGreaterThan(0);
    for (const step of steps) {
      if (step.startsWith('open ')) {
        expect(OPEN.test(step)).toBe(true);
      } else {
        expect(MOVE.test(step)).toBe(true);
      }
    }
  });

  it.each(HOMES)('%s ends the way back to the quest master by asking for a quest', (home) => {
    expect(HOME_PATHS[home].to_quest_master.at(-1)).toBe('pq request find');
  });

  it('only Shadow has a gem merchant path today, and it ends in the buy command', () => {
    const withGem = HOMES.filter((home) => HOME_PATHS[home].gem_merchant.length > 0);
    expect(withGem).toEqual(['shadow']);
    expect(HOME_PATHS.shadow.gem_merchant.at(-1)).toBe('buy blue');
  });

  it("walks Shadow to the quest master by the East Gate (18 moves, no door), not the loop through King's Way (33)", () => {
    // 26 turn-ins by the player in the logs of 2026-12-18 to 12-25: southeast, east twice, south five, west five, north four, northwest
    expect(HOME_PATHS.shadow.quest_master).toEqual([
      ...['se', 'e', 'e', 's', 's', 's', 's', 's', 'w', 'w', 'w', 'w', 'w', 'n', 'n', 'n', 'n', 'nw'],
    ]);
    expect(HOME_PATHS.shadow.quest_master.some((step) => step.startsWith('open'))).toBe(false);
  });

  it("walks Shadow from the quest master to Ethan's store as the player does (6 of 6), then buys", () => {
    expect(HOME_PATHS.shadow.gem_merchant).toEqual(['se', 's', 's', 's', 's', 'w', 'n', 'buy blue']);
  });

  it("has Shadow's vault walk built in: recall to the Chamber of Repose, the same way as to rest", () => {
    expect(HOME_PATHS.shadow.vault).toEqual(HOME_PATHS.shadow.to_resting_room);
    expect(HOME_PATHS.shadow.vault.at(-1)).toBe('enter mirror');
  });

  it('gives Shadow the slum lord gate and the quest master room to walk to by the map (E66)', () => {
    expect(HOME_SHORTCUTS.shadow).toEqual({
      gate: 'c gate slum lord',
      place: { area: 'Verminasia', room: 'Room of Holy Ceremony' },
    });
  });

  it('keeps every shortcut a cast spell for a home that has paths, and the others without one', () => {
    for (const key of Object.keys(HOME_SHORTCUTS) as HomeKey[]) {
      expect(HOME_PATHS[key]).toBeDefined();
      expect(HOME_SHORTCUTS[key]!.gate).toMatch(/^c(ast)? gate /);
    }
    expect(HOME_SHORTCUTS.wargar).toBeUndefined();
  });
});
