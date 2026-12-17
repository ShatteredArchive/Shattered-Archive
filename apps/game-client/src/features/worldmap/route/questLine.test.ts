// apps/game-client/src/features/worldmap/route/questLine.test.ts
import { isQuestHandIn, isQuestItemPickup, parseQuestLine, parseStolenItem } from './questLine';

const ESC = String.fromCharCode(27);
const said = (words: string, who = 'The Royal Taskmaster of Verminasia'): string => `${who} says '${words}'`;

describe('parseQuestLine', () => {
  it('reads the area and the room from the quest master’s line, colour codes and all', () => {
    expect(parseQuestLine(said('Look in the general vicinity of Algoron for A Hallway!'))).toEqual([
      { area: 'Algoron', room: 'A Hallway' },
    ]);
    expect(
      parseQuestLine(said(`${ESC}[1;33mLook in the general vicinity of {GNew {xThalos for The Bank!${ESC}[0m`)),
    ).toEqual([{ area: 'New Thalos', room: 'The Bank' }]);
  });

  it('keeps apostrophes whole, and takes another quest master’s title', () => {
    expect(
      parseQuestLine(
        said("Look in the general vicinity of Mahn-Tor's Keep for The Beastlord's Den!", 'The Bishop of New Thalos'),
      ),
    ).toEqual([{ area: "Mahn-Tor's Keep", room: "The Beastlord's Den" }]);
  });

  it('offers every reading when a name holds the word "for"', () => {
    expect(parseQuestLine(said('Look in the general vicinity of the Hall for the Lost for A Crypt!'))).toEqual([
      { area: 'the Hall', room: 'the Lost for A Crypt' },
      { area: 'the Hall for the Lost', room: 'A Crypt' },
    ]);
  });

  it('reads the same words with no speaker, which pq info prints', () => {
    expect(
      parseQuestLine(`${ESC}[0;37mLook in the general vicinity of Gahboom Hill for An Uneven, Hot Corridor!`),
    ).toEqual([{ area: 'Gahboom Hill', room: 'An Uneven, Hot Corridor' }]);
  });

  it('takes the line behind a prompt', () => {
    expect(parseQuestLine(`<20hp 30m 40mv> ${said('Look in the general vicinity of Algoron for A Hallway!')}`)).toEqual(
      [{ area: 'Algoron', room: 'A Hallway' }],
    );
  });

  it.each([
    ['a player saying the same words', "Bob says 'Look in the general vicinity of Algoron for A Hallway!'"],
    [
      'a player quoting the quest master',
      `Bob says '${said('Look in the general vicinity of Algoron for A Hallway!')}'`,
    ],
    ['your own words', "You say 'Look in the general vicinity of Algoron for A Hallway!'"],
    ['another line of the quest master', said('May the gods go with you!')],
    ['a line with no room', said('Look in the general vicinity of Algoron!')],
    ['a line whose names are blank', said('Look in the general vicinity of   for  !')],
    ['the end of a player’s wrapped speech', "Look in the general vicinity of Algoron for A Hallway!'"],
    ['the words in the middle of a sentence', 'I said Look in the general vicinity of Algoron for A Hallway!'],
    ['ordinary text', 'The wind blows.'],
  ])('is null for %s', (_, line) => {
    expect(parseQuestLine(line)).toBeNull();
  });
});

describe('the end of a quest', () => {
  it('reads the stolen item from the quest master, colour codes and a prompt aside', () => {
    expect(parseStolenItem(said('Vile thieves have stolen the Crown Jewels from the royal treasury!'))).toBe('the crown jewels');
    expect(
      parseStolenItem(`<20hp 30m 40mv> ${said(`${ESC}[1;33mVile thieves have stolen a Jade idol from the royal treasury!${ESC}[0m`)}`),
    ).toBe('a jade idol');
    expect(parseStolenItem("A guard says 'Vile thieves have stolen a Jade idol from the royal treasury!'")).toBeNull();
    expect(parseStolenItem('Vile thieves have stolen a Jade idol from the royal treasury!')).toBeNull();
    expect(parseStolenItem(said('Look in the general vicinity of Algoron for A Hallway!'))).toBeNull();
  });

  it('knows the pickup of the five known items, and of the item the quest master named', () => {
    expect(isQuestItemPickup('You get the Crown Jewels.', null)).toBe(true);
    expect(isQuestItemPickup("You get the King's sceptre.", null)).toBe(true);
    expect(isQuestItemPickup('You get a Blue diamond shard.', null)).toBe(true);
    expect(isQuestItemPickup(`${ESC}[1mYou get a bright green emerald.${ESC}[0m`, null)).toBe(true);
    expect(isQuestItemPickup('You get a Jade idol.', null)).toBe(false);
    expect(isQuestItemPickup('You get a Jade idol.', 'a jade idol')).toBe(true);
  });

  it('does not take another thing picked up, a pickup from a container, or someone else getting it', () => {
    expect(isQuestItemPickup('You get a rusty dagger.', 'a jade idol')).toBe(false);
    expect(isQuestItemPickup('You get the Crown Jewels from a chest.', null)).toBe(false);
    expect(isQuestItemPickup('Bob gets the Crown Jewels.', null)).toBe(false);
    expect(isQuestItemPickup('You get the Crown Jewels.', 'something else')).toBe(true);
  });

  it('knows the item handed in, and the congratulation that stands in for it', () => {
    expect(isQuestHandIn('You hand the Crown Jewels to The Royal Taskmaster of Verminasia.')).toBe(true);
    expect(isQuestHandIn('<1hp 1m 1mv> You hand a Jade idol to The Bishop of New Thalos.')).toBe(true);
    expect(isQuestHandIn(said('Congratulations on completing the quest!'))).toBe(true);
    expect(isQuestHandIn('Bob hands the Crown Jewels to The Royal Taskmaster.')).toBe(false);
    expect(isQuestHandIn(said('Look in the general vicinity of Algoron for A Hallway!'))).toBe(false);
  });
});
