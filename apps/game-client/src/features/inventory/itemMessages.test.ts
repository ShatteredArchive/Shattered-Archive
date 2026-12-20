import { parseItemMessage } from './itemMessages';

const add = (name: string, count = 1) => ({ kind: 'add', name, count });
const remove = (name: string, count = 1) => ({ kind: 'remove', name, count });
const read = (line: string) => {
  const found = parseItemMessage(line);
  return found && found.kind !== 'death' ? { kind: found.kind, name: found.names[0], count: found.count } : found;
};

describe('parseItemMessage', () => {
  it.each([
    ['You get a test apple.', add('a test apple')],
    ['You get a test apple from the corpse of a test rat.', add('a test apple')],
    ['You get 2 test potions from a test pouch (in inventory).', add('test potions', 2)],
    ['You get a bag of scraps from several tests from a test chest.', add('a bag of scraps from several tests')],
    ['You get a bag of scraps from several tests.', add('a bag of scraps from several tests')],
    ['You buy a test potion for 100 silver.', add('a test potion')],
    ['You buy 3 test potions for 300 silver.', add('test potions', 3)],
    ['Testfriend gives you a test apple.', add('a test apple')],
    ['A test guard gives you ancient test axe.', add('ancient test axe')],
    ['You drop a test apple.', remove('a test apple')],
    ['You give a ticket to the test fair to Testfriend.', remove('a ticket to the test fair')],
    ['You put a book bound in test hide in a test box (in inventory).', remove('a book bound in test hide')],
    ['You put 12 test gems in a test pouch.', remove('test gems', 12)],
    ['You sell a test apple for 0 silver and 150 gold pieces.', remove('a test apple')],
    ['You sell a test apple for 5 silver.', remove('a test apple')],
    ['You quaff a test potion.', remove('a test potion')],
    ['You eat a test apple.', remove('a test apple')],
    ['You recite a test scroll.', remove('a test scroll')],
    ['Your a test staff blazes bright and is gone.', remove('a test staff')],
    ['Your a test figurine explodes into fragments.', remove('a test figurine')],
    ['You wear a test ring on your left finger.', remove('a test ring')],
    ['You wield a test lance.', remove('a test lance')],
    ['You put a test quiver on your shoulder.', remove('a test quiver')],
    ['You stop using a test ring.', add('a test ring')],
    ['You have been KILLED!!', { kind: 'death' }],
  ])('reads %j', (line, expected) => {
    expect(read(line)).toEqual(expected);
  });

  it('offers every reading of an item taken from somewhere, the likeliest first', () => {
    expect(parseItemMessage('You get a letter from the test king from a test desk.')).toMatchObject({
      names: ['a letter', 'a letter from the test king from a test desk', 'a letter from the test king'],
    });
  });

  it.each([
    ['You get 20 silver coins and 7 gold coins from the corpse of a test rat.'],
    ['You get a silver coin.'],
    ['You drop 5 gold coins.'],
    ['You give a test monk in a dark robe 1 gold.'],
    ['You put your mind in order.'],
    ['You zap Testfoe with a test figurine.'],
    ['You drink water from a test decanter.'],
    ['You get the point, these reminders are getting on my'],
    ['You receive 518 experience points.'],
    ['You take a more defensive stance.'],
    ["Testfriend says 'You drop a test apple.'"],
    ["Testfriend says 'Bob gives you a test apple.'"],
    ['[Chat] Testfriend gives you a test apple.'],
    ['A test guard gives you a stern look.'],
    ['It gives you less strength.'],
    ['   You drop a test apple.'],
    ['A test rat DISARMS you and sends your weapon flying!'],
  ])('reads nothing from %j', (line) => {
    expect(parseItemMessage(line)).toBeNull();
  });
});
