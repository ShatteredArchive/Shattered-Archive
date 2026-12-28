import { collectedLine, parsePickupRules, pickupRuleFor } from './afterPickup';

const CABINET = { area: 'Jovar', room: 'Kitchen', commands: 'open cab;get all cab;recall', sell: 'sell flat' };

describe('parsePickupRules: the vault of a rule', () => {
  const VAULT = {
    commands: 'put flat vault',
    item: 'flatware',
    baseGold: 150,
    whenShopHolds: 3,
    whenOfferBelow: 100,
    room: 'Chamber of Repose',
  };
  const parse = (vault: unknown) => parsePickupRules(JSON.stringify([{ area: 'Jovar', sell: 'sell flat', vault }]));

  it('reads a vault with its condition, item word and room', () => {
    const { rules, problems } = parse(VAULT);
    expect(problems).toEqual([]);
    expect(rules[0].vault).toEqual({ ...VAULT, commands: ['put flat vault'] });
  });

  it('has no vault when none is given', () => {
    expect(parsePickupRules(JSON.stringify([{ area: 'Jovar', sell: 'sell flat' }])).rules[0].vault).toBeNull();
  });

  it('reads a numeric text and a missing room as none', () => {
    const { rules } = parse({ commands: ['put flat vault'], item: ' flatware ', whenShopHolds: '4' });
    expect(rules[0].vault).toEqual({
      commands: ['put flat vault'],
      room: null,
      item: 'flatware',
      baseGold: 0,
      whenShopHolds: 4,
      whenOfferBelow: 0,
    });
  });

  it.each([
    ['not an object', 'put it', 'is not an object'],
    ['no commands', { ...VAULT, commands: '' }, 'no commands or no item word'],
    ['an item word that is not text', { ...VAULT, item: 5 }, 'no commands or no item word'],
    ['no commands at all', { item: 'flatware', whenShopHolds: 3 }, 'no commands or no item word'],
    ['no item word', { ...VAULT, item: '' }, 'no commands or no item word'],
    ['commands that are not text', { ...VAULT, commands: [3] }, 'no commands or no item word'],
    ['no condition', { ...VAULT, whenShopHolds: 0, whenOfferBelow: 0 }, 'no condition'],
    ['an offer limit with no base price', { ...VAULT, baseGold: 0, whenShopHolds: 0 }, 'no baseGold'],
  ])('keeps the rule but drops a vault with %s, and says why', (_name, vault, problem) => {
    const { rules, problems } = parse(vault);
    expect(rules).toHaveLength(1);
    expect(rules[0].vault).toBeNull();
    expect(problems.join(' ')).toContain(problem as string);
  });
});

describe('parsePickupRules', () => {
  it('is no rules, and no problem, for an empty setting, an empty list and a missing one (E69)', () => {
    for (const value of ['', '[]', '  ', undefined, null])
      expect(parsePickupRules(value)).toEqual({ rules: [], problems: [] });
  });

  it('reads a rule: the area in lower case, the room as written, commands and sales as lists', () => {
    const { rules, problems } = parsePickupRules(JSON.stringify([CABINET]));
    expect(problems).toEqual([]);
    expect(rules).toEqual([
      {
        area: 'jovar',
        room: 'Kitchen',
        commands: ['open cab', 'get all cab', 'recall'],
        sell: ['sell flat'],
        item: 'flat',
        vault: null,
      },
    ]);
  });

  it('takes commands as a list too, trims them, drops empty ones, and a missing room as none', () => {
    const { rules } = parsePickupRules(
      JSON.stringify([{ area: 'Ice Cavern', commands: [' get all chest ', '', 'recall'], sell: ['sell a', 'sell b'] }]),
    );
    expect(rules).toEqual([
      {
        area: 'ice cavern',
        room: null,
        commands: ['get all chest', 'recall'],
        sell: ['sell a', 'sell b'],
        item: 'a',
        vault: null,
      },
    ]);
  });

  it('takes a rule with only a sale, and leaves out a rule with nothing to do', () => {
    expect(parsePickupRules(JSON.stringify([{ area: 'x', sell: 'sell a' }])).rules).toHaveLength(1);
    const result = parsePickupRules(JSON.stringify([{ area: 'x' }, { area: 'y', commands: '' }]));
    expect(result.rules).toEqual([]);
    expect(result.problems).toEqual([
      'Rule 1 has no commands and nothing to sell: left out.',
      'Rule 2 has no commands and nothing to sell: left out.',
    ]);
  });

  it('leaves out the entries that are wrong, says which, and keeps the good ones', () => {
    const result = parsePickupRules(
      JSON.stringify([5, { room: 'Kitchen', commands: 'recall' }, { area: 'a', commands: 7 }, [], CABINET]),
    );
    expect(result.rules.map((r) => r.area)).toEqual(['jovar']);
    expect(result.problems).toEqual([
      'Rule 1 is not an object: left out.',
      'Rule 2 has no area: left out.',
      'Rule 3 has commands that are not text: left out.',
      'Rule 4 is not an object: left out.',
    ]);
  });

  it('is no rules, with one line, for text that is not JSON or not a list', () => {
    expect(parsePickupRules('{not json')).toEqual({
      rules: [],
      problems: ['The after-pickup rules are not valid JSON, so none were used.'],
    });
    expect(parsePickupRules('{"area":"x"}')).toEqual({
      rules: [],
      problems: ['The after-pickup rules must be a list, so none were used.'],
    });
  });
});

describe('the item a rule collects and sells', () => {
  const itemOf = (rule: Record<string, unknown>) => parsePickupRules(JSON.stringify([{ area: 'Jovar', ...rule }])).rules[0]?.item;

  it.each([
    ['the rule\u2019s own item', { sell: 'sell flat', item: ' flatware ' }, 'flatware'],
    ['the vault\u2019s item before the sale command', { sell: 'sell flat', vault: { commands: 'put f vault', item: 'flatware', whenShopHolds: 1 } }, 'flatware'],
    ['the word after sell', { sell: 'sell flat' }, 'flat'],
    ['the word after a count or all.', { sell: 'sell all.flatware' }, 'flatware'],
    ['the word after a number', { sell: 'sell 2.flat' }, 'flat'],
    ['none for a bare sell all', { sell: 'sell all' }, null],
    ['none when the rule sells nothing', { commands: 'get all cab' }, null],
  ])('takes %s', (_why, rule, item) => {
    expect(itemOf(rule)).toBe(item);
  });
});

describe('collectedLine', () => {
  it('is true for the game taking the item out of a container, whatever the case', () => {
    expect(collectedLine('You get a set of golden flatware from a wooden china cabinet.', 'flatware')).toBe(true);
    expect(collectedLine('you take A SET OF GOLDEN FLATWARE from the chest', 'Flat')).toBe(true);
  });

  it.each([
    ['another item', 'You get a rusty spoon from a wooden china cabinet.'],
    ['an item picked up from the floor', 'You get a set of golden flatware.'],
    ['a line that only mentions it', 'Servants pull huge golden flatware from a drawer.'],
  ])('is false for %s', (_why, line) => {
    expect(collectedLine(line, 'flatware')).toBe(false);
  });

  it('is false for a blank item word', () => {
    expect(collectedLine('You get a set of golden flatware from a cabinet.', '  ')).toBe(false);
  });
});

describe('pickupRuleFor', () => {
  const { rules } = parsePickupRules(JSON.stringify([CABINET, { area: 'ice cavern', commands: 'recall' }]));

  it('is the first rule for the area, in any case', () => {
    expect(pickupRuleFor(rules, 'JOVAR')?.room).toBe('Kitchen');
    expect(pickupRuleFor(rules, ' Ice Cavern ')?.commands).toEqual(['recall']);
  });

  it('is null for an area with no rule and for no area', () => {
    expect(pickupRuleFor(rules, 'Ivory Waste')).toBeNull();
    expect(pickupRuleFor(rules, null)).toBeNull();
    expect(pickupRuleFor([], 'jovar')).toBeNull();
  });
});
