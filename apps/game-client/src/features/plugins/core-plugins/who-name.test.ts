import { heardNames, whoName } from './who-name';

const nobody = () => false;
const heard = (...names: string[]) => (word: string) => names.includes(word);

describe('whoName', () => {
  it('skips ranks and titles, several deep', () => {
    expect(whoName('Vyraek Atazra', nobody)).toEqual({ name: 'Vyraek', before: [] });
    expect(whoName('High Priest Lady Testvorn Ashe, of somewhere', nobody)).toEqual({ name: 'Testvorn', before: ['High', 'Priest', 'Lady'] });
    expect(whoName('Aboleth Testvorn Asfur.', nobody).name).toBe('Testvorn');
  });

  it('takes a name already heard over a title no list knows', () => {
    expect(whoName('Zorbmaster Testvorn', nobody).name).toBe('Zorbmaster');
    expect(whoName('Zorbmaster Testvorn', heard('Testvorn'))).toEqual({ name: 'Testvorn', before: ['Zorbmaster'] });
  });

  it('prefers a heard name that is no title, and still allows a player named like one', () => {
    expect(whoName('Shade Testvorn', heard('Shade', 'Testvorn')).name).toBe('Testvorn');
    expect(whoName('Shade Ashe', heard('Shade')).name).toBe('Shade');
  });

  it('reads past civic, rank and custom titles the rosters showed up', () => {
    for (const title of ['Mayor', 'Tactician', 'Headmistress', 'Chief_librarian', 'Magus-murshid', 'Rom-baro']) {
      expect(whoName(`${title} Testvorn`, nobody)).toEqual({ name: 'Testvorn', before: [title] });
    }
  });

  it('keeps the last word when every word is a title', () => {
    expect(whoName('Lord Shade', nobody)).toEqual({ name: 'Shade', before: ['Lord'] });
  });

  it('looks for a heard name only in the first six words, and gives an empty name for an empty line', () => {
    expect(whoName('Testvorn of the far and ancient Kessa', heard('Kessa')).name).toBe('Testvorn');
    expect(whoName('<*>', nobody)).toEqual({ name: '', before: [] });
  });
});

describe('heardNames', () => {
  it.each([
    ["Testvorn OOC: 'hello'", ['Testvorn']],
    ["(AFK) Testvorn OOC Clan: 'hello'", ['Testvorn']],
    ["Testvorn Bloodbath: 'gg'", ['Testvorn']],
    ['[ Red Robes ] Testvorn got toasted by Kessa [ Justice ]  (Arena)', ['Testvorn', 'Kessa']],
    ["Someone OOC: 'hi'", []],
    ["The priest says 'welcome'", []],
    ['You swing your sword.', []],
  ])('%s', (line, names) => {
    expect(heardNames(line)).toEqual(names);
  });
});
