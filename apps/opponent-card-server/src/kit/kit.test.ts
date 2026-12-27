import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { withSection } from '../assess/section.js';
import { kitOf, section } from './kit.js';
import { loadKit } from './load.js';
import { run, weaponItems } from './run.js';
import { groupOf, Tracker } from './tracker.js';

// Every name and item here is invented or a plain game item.
const ITEMS = weaponItems([
  { item_name: 'a test blade', item_type: 'weapon', damage_type: 'slash' },
  { item_name: 'a test fang', item_type: 'weapon', damage_type: 'frbite' },
  { item_name: 'a test sheath', item_type: 'armor', damage_type: null },
]);

const LOG = [
  '[ A Room ] Testvorn is using:',
  '<worn on torso>     (Glowing) a steel dragonskin breastplate',
  '<worn on head>      (Glowing) a golden dragonskin platemail helmet',
  '<worn on feet>      (Glowing) some plain boots',
  '<wielded>           (Glowing) (Humming) a test',
  'fang',
  '<sheathed>          a test sheath',
  '<1/1hp> a prompt ends the listing',
  'Testvorn wears some steel dragonskin cloth sleeves on his arms.',
  'Testvorn gets some black dragonskin cloth gloves from a chest.',
  "Testvorn says 'Stranger wears a red dragonskin cloth helmet on his head.'",
  'Stranger wears a red dragonskin cloth helmet on his head.',
  'Testvorn gets a red dragonskin from the corpse.',
  "Testvorn's slash wounds Kessa!",
  'A test blade draws life from Kessa.',
  "Testvorn's slash wounds Kessa!",
  'A test blade draws life from Kessa.',
  "Testvorn's slash hits you.",
  'You are shocked by a test blade.',
  "Testvorn's shocking bite does UNSPEAKABLE things to you!",
  'You are shocked by a test blade.',
  "Testvorn's kick hits Kessa.",
  "Testvorn's kick hits Kessa.",
  'A flash of holy power erupts from a test blade and hits Kessa!',
  'Kessa is poisoned by the venom on a test blade.',
  'one', 'two', 'three', 'four',
  'A test blade draws life from Kessa.',
  "Stranger's slash wounds Kessa!",
  'A dull thing draws life from Kessa.',
  'Your slash wounds Kessa!',
];

const scanned = (lines = LOG) => {
  const tracker = new Tracker(new Set(['Testvorn', 'Quiet']));
  lines.forEach((line) => tracker.push(line));
  tracker.end();
  return tracker.players.get('Testvorn')!;
};

describe('Tracker', () => {
  it('takes dragonskin from listings and the lines about pieces, by color and slot', () => {
    expect([...scanned().skins].map(([color, slots]) => [color, [...slots].sort()])).toEqual([
      ['steel', ['arms', 'torso']],
      ['gold', ['head']],
      ['black', ['hands']],
    ]);
  });

  it('counts their attack words and ties effects to the weapon they had just swung', () => {
    const seen = scanned();
    expect(Object.fromEntries(seen.words)).toEqual({ slash: 3, 'shocking bite': 1, kick: 2 });
    expect(Object.fromEntries(seen.flags)).toEqual({ vampiric: 2, shocking: 2, holy: 1, poison: 1 });
    expect(seen.weapons.get('a test fang')).toMatchObject({ listed: true });
    expect([...seen.weapons.keys()]).not.toContain('a dull thing');
  });

  it('finishes a listing still open when the log ends', () => {
    expect(scanned(['Testvorn is using:', '<wielded> a test blade']).weapons.get('a test blade')!.listed).toBe(true);
  });

  it('groups words as the server does', () => {
    expect([groupOf('thrust'), groupOf('pound'), groupOf('wrath'), groupOf('kick')]).toEqual(['pierce', 'bash', 'magic', null]);
  });
});

describe('kitOf', () => {
  it('keeps what was seen more than once and says what each weapon does', () => {
    const kit = kitOf(scanned(), ITEMS)!;
    expect(kit.types).toEqual([{ group: 'slash', words: ['slash'] }]);
    expect(kit.others).toEqual(['kick']);
    expect(kit.risks).toEqual(['vampiric', 'shocking']);
    expect(kit.weapons).toEqual([
      { name: 'a test fang', damage: ['freezing bite'], risks: [] },
      { name: 'a test blade', damage: ['slash'], risks: ['vampiric', 'shocking'] },
    ]);
  });

  it('works out an unknown weapon from its swings, and is null with nothing to say', () => {
    const lines = Array.from({ length: 3 }, () => ["Testvorn's crush hits Kessa.", 'An odd maul freezes Kessa.']).flat();
    expect(kitOf(scanned(lines), ITEMS)!.weapons).toEqual([{ name: 'an odd maul', damage: ['crush'], risks: ['frost'] }]);
    expect(kitOf(scanned(["Testvorn's slash hits Kessa."]), ITEMS)).toBeNull();
  });

  it('writes the card section', () => {
    const text = section(kitOf(scanned(), ITEMS)!);
    expect(text).toContain('- Seen with Steel dragon skin (arms, torso)\n');
    expect(text).toContain('- Damage types: slash\n- Other attacks: kick\n- Weapon effects: vampiric');
    expect(text).toContain('### Weapons\n\n- a test fang: freezing bite\n');
    expect(section({ skins: [], types: [], others: [], risks: [], weapons: [{ name: 'x', damage: [], risks: [] }] })).toBe(
      '## Gear and damage\n\n\n### Weapons\n\n- x: damage type unknown\n',
    );
    expect(section({ skins: [{ color: 'red', slots: ['head'] }], types: [], others: [], risks: [], weapons: [] })).toBe(
      '## Gear and damage\n\n- Seen with Red dragon skin (head)\n',
    );
  });
});

describe('run and loadKit', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'kit-'));
    for (const name of ['Testvorn', 'Quiet']) await mkdir(path.join(root, 'players', name), { recursive: true });
    await writeFile(path.join(root, 'players', 'Testvorn', 'card.md'), '# Testvorn\n\n## Assessment\n\n- a\n');
    await writeFile(path.join(root, 'players', 'Quiet', 'kit.json'), '{}');
    await writeFile(path.join(root, 'players', 'stray.txt'), '');
    await writeFile(path.join(root, 'a.txt'), `${LOG.join('\n')}\n`);
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it('writes each kit after the sections already there, once however often it runs', async () => {
    const players = path.join(root, 'players');
    const roots = { text: root, jsonl: path.join(root, 'none'), arena: path.join(root, 'none') };
    await run(players, roots, ITEMS);
    const card = await readFile(path.join(players, 'Testvorn', 'card.md'), 'utf8');
    expect(card).toContain('## Assessment\n\n- a\n\n## Gear and damage');
    expect(await run(players, roots, ITEMS)).toEqual({ logs: 1, players: 2, withKit: 1, withSkins: 1, withWeapons: 1 });
    expect(await readFile(path.join(players, 'Testvorn', 'card.md'), 'utf8')).toBe(card);
    expect((await loadKit(players, 'testvorn'))!.name).toBe('Testvorn');
    expect(await loadKit(players, 'Quiet')).toBeNull();
    expect(await loadKit(players, 'Nobody')).toBeNull();
    expect(await loadKit(undefined, 'Testvorn')).toBeNull();
    expect(await loadKit(path.join(root, 'none'), 'Testvorn')).toBeNull();
    expect(await readFile(path.join(players, 'Quiet', 'card.md'), 'utf8')).toBe('# Quiet\n');
  });
});

describe('withSection', () => {
  it('replaces a section where it stands and leaves those after it', () => {
    const card = '# A\n\n## One\n\n- 1\n\n## Two\n\n- 2\n';
    expect(withSection(card, '## One', '## One\n\n- new\n')).toBe('# A\n\n## One\n\n- new\n\n## Two\n\n- 2\n');
    expect(withSection(card, '## One', null)).toBe('# A\n\n## Two\n\n- 2\n');
  });
});
