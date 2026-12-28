// apps/game-client/src/features/worldmap/route/questLine.test.ts
import {
  createColourLines,
  isActiveQuestInfo,
  isMayRequestQuest,
  isNotOnQuest,
  isQuestAgain,
  parseQuestCooldown,
  parseRecoverItem,
  isQuestCleared,
  isQuestStep,
  parseQuestKind,
  parseUncovered,
  isQuestGiven,
  isQuestHandIn,
  isQuestItemPickup,
  isRecallBound,
  parseQuestHint,
  parseStepArea,
  parseQuestLine,
  parseReturnLine,
  parseStolenItem,
} from './questLine';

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
    expect(parseStolenItem(said('Vile thieves have stolen the Crown Jewels from the royal treasury!'))).toBe(
      'the crown jewels',
    );
    expect(
      parseStolenItem(
        `<20hp 30m 40mv> ${said(`${ESC}[1;33mVile thieves have stolen a Jade idol from the royal treasury!${ESC}[0m`)}`,
      ),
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

describe('isQuestGiven', () => {
  it('is true for the quest master speaking a quest, with colour codes or a prompt in front', () => {
    expect(isQuestGiven(said('Look in the general vicinity of Algoron for A Hallway!'))).toBe(true);
    expect(isQuestGiven(`<20hp 30m 40mv> ${said('Look in the general vicinity of {GAlgoron for A Hallway!')}`)).toBe(
      true,
    );
    expect(
      isQuestGiven(said('Look in the general vicinity of Mahn-Tor for The Den!', 'The Bishop of New Thalos')),
    ).toBe(true);
  });

  it('is true for the stolen-item speech alone, which an Elite quest has in place of the place line', () => {
    expect(isQuestGiven(said('Vile thieves have stolen the royal signet ring from the royal treasury!'))).toBe(true);
    expect(
      isQuestGiven(
        `<20hp 30m 40mv> ${said("Vile thieves have stolen the King's solid gold chamber pot from the royal treasury!")}`,
      ),
    ).toBe(true);
    expect(isQuestGiven(said('Vile thieves have stolen {ga {xvaluable painting from the royal treasury!'))).toBe(true);
  });

  it('is false for the speakerless quest status, another player, the thieves line of a player, a prompt-less status and other talk', () => {
    expect(isQuestGiven('Look in the general vicinity of Algoron for A Hallway!')).toBe(false);
    expect(isQuestGiven(said('Look in the general vicinity of Algoron for A Hallway!', 'Bob'))).toBe(false);
    expect(isQuestGiven(said('Vile thieves have stolen the crown jewels from the royal treasury!', 'Bob'))).toBe(false);
    expect(isQuestGiven('Normal Find - 100 to 150 QP, plus any daily bonus.')).toBe(false);
    expect(isQuestGiven('You ask The Royal Taskmaster of Verminasia for a quest.')).toBe(false);
    expect(isQuestGiven(said('Come back when you are stronger.'))).toBe(false);
    expect(isQuestGiven('')).toBe(false);
  });
});

describe('isRecallBound', () => {
  it('is true for the game’s answer to a bind, with colour codes or a prompt in front', () => {
    expect(isRecallBound('You will now recall to this room.')).toBe(true);
    expect(isRecallBound(`${ESC}[0m<20/20hp 100/100m 38/100mv 1850tnl> You will now recall to this room.`)).toBe(true);
    expect(isRecallBound(`${ESC}[1;33mYou will now recall to this room.${ESC}[0m`)).toBe(true);
  });

  it('is false for another player quoting it, a different sentence and nothing', () => {
    expect(isRecallBound("Bob says 'You will now recall to this room.'")).toBe(false);
    expect(isRecallBound("You tell Bob 'You will now recall to this room.'")).toBe(false);
    expect(isRecallBound('You will now recall to this room. Or not.')).toBe(false);
    expect(isRecallBound('You will now recall to the temple.')).toBe(false);
    expect(isRecallBound('')).toBe(false);
  });
});

describe('isQuestCleared', () => {
  it('is true for the game’s answer to pq clear, with colour codes or a prompt in front', () => {
    expect(isQuestCleared('Quest cleared.')).toBe(true);
    expect(isQuestCleared(`${ESC}[1;32mQuest cleared.${ESC}[0m`)).toBe(true);
    expect(isQuestCleared('<20/20hp 100/100m 38/100mv 1850tnl> Quest cleared.')).toBe(true);
  });

  it('is false for another sentence, a player saying it and nothing', () => {
    expect(isQuestCleared('You may request a quest now.')).toBe(false);
    expect(isQuestCleared("Bob says 'Quest cleared.'")).toBe(false);
    expect(isQuestCleared('Quest cleared. Or not.')).toBe(false);
    expect(isQuestCleared('')).toBe(false);
  });
});

describe('parseReturnLine', () => {
  it('reads the area and the room from the line pq info prints, with colour codes or a prompt in front', () => {
    expect(
      parseReturnLine('Return to The Royal Taskmaster of Verminasia in Room of Holy Ceremony (Verminasia).'),
    ).toEqual({
      area: 'Verminasia',
      rooms: ['Room of Holy Ceremony'],
    });
    expect(
      parseReturnLine(`${ESC}[1;33mReturn to The Bishop of New Thalos in The Nave (New Thalos).${ESC}[0m`),
    ).toEqual({
      area: 'New Thalos',
      rooms: ['The Nave'],
    });
    expect(
      parseReturnLine('<20/20hp 100/100m 38/100mv 1850tnl> Return to The Taskmaster in A Hall (Algoron).'),
    ).toEqual({
      area: 'Algoron',
      rooms: ['A Hall'],
    });
  });

  it('lists every reading when the room title holds the word in, and takes the last brackets for the area', () => {
    expect(parseReturnLine('Return to The Warden in Lost in the Woods (Hollow Hills).')).toEqual({
      area: 'Hollow Hills',
      rooms: ['Lost in the Woods', 'the Woods'],
    });
    expect(parseReturnLine('Return to The Warden in The Gate (North) (Algoron).')).toEqual({
      area: 'Algoron',
      rooms: ['The Gate (North)'],
    });
  });

  it('is null for other lines, a player saying it and a line with no room or area', () => {
    expect(parseReturnLine("Bob says 'Return to The Taskmaster in A Hall (Algoron).'")).toBeNull();
    expect(parseReturnLine('Return to the temple.')).toBeNull();
    expect(parseReturnLine('Return to The Taskmaster (Algoron).')).toBeNull();
    expect(parseReturnLine('Return to The Taskmaster in  (Algoron).')).toBeNull();
    expect(parseReturnLine('Question the tinker at An Ice Crystal Cavern in The Venerable Forest.')).toBeNull();
    expect(parseReturnLine('')).toBeNull();
  });
});

describe('parseQuestLine: the steps of an Elite quest', () => {
  it('reads the room and the area from the step lines the game prints', () => {
    expect(parseQuestLine('Question the tinker at An Ice Crystal Cavern in The Venerable Forest.')).toEqual([
      { area: 'The Venerable Forest', room: 'An Ice Crystal Cavern' },
    ]);
    expect(parseQuestLine('Look for the cache at Stairway in Jovar.')).toEqual([{ area: 'Jovar', room: 'Stairway' }]);
    expect(parseQuestLine(`${ESC}[1;33mQuestion the pilgrim at A trophy room in Ivory Waste.${ESC}[0m`)).toEqual([
      { area: 'Ivory Waste', room: 'A trophy room' },
    ]);
    expect(parseQuestLine('<20hp 30m 40mv> Question the beggar at Eastern Wing in Jovar.')).toEqual([
      { area: 'Jovar', room: 'Eastern Wing' },
    ]);
  });

  it('lists every reading when the room or the area holds the word in (E29)', () => {
    expect(parseQuestLine('Question the courier at Lost in the Woods in Hollow Hills.')).toEqual([
      { area: 'the Woods in Hollow Hills', room: 'Lost' },
      { area: 'Hollow Hills', room: 'Lost in the Woods' },
    ]);
  });

  it('is null for a step with no area, another player saying it and the other words of the quest', () => {
    expect(parseQuestLine('Question the tinker at Nowhere.')).toBeNull();
    expect(parseQuestLine("Bob says 'Question the tinker at A Hall in Algoron.'")).toBeNull();
    expect(parseQuestLine('Question the tinker at  in Algoron.')).toBeNull();
    expect(parseQuestLine('Recover the King’s solid gold chamber pot.')).toBeNull();
    expect(parseQuestLine('The trail leads east from here.')).toBeNull();
  });
});

describe('parseStepArea', () => {
  it('is the area after the last " in ", in lower case, for a question step and the cache step', () => {
    expect(parseStepArea('Question the tinker at Second Floor in Jovar.')).toBe('jovar');
    expect(parseStepArea('Question the pilgrim at A trophy room in Ivory Waste.')).toBe('ivory waste');
    expect(parseStepArea('Look for the cache at An Ice Crystal Cavern in The Venerable Forest.')).toBe(
      'the venerable forest',
    );
    expect(parseStepArea('Question the beggar at The Inn in the Woods in Jovar.')).toBe('jovar');
    expect(parseStepArea(`<10hp> Question the tinker at Second Floor in Jovar.`)).toBe('jovar');
  });

  it('is null for a line that is not a step, and for a step with no area', () => {
    expect(parseStepArea('Elite Find - 400 to 600 QP, plus any daily bonus.')).toBeNull();
    expect(parseStepArea('Question the tinker at Second Floor.')).toBeNull();
    expect(parseStepArea('Question the tinker at Second Floor in .')).toBeNull();
    expect(parseStepArea('')).toBeNull();
  });
});

describe('parseQuestHint', () => {
  const hint = (text: string, code = '1;33'): string => `${text}${ESC}[${code}m`;

  it('is the command the yellow span at the end of the room line holds, in lower case', () => {
    expect(parseQuestHint(`A nervous beggar beckons you closer. ${hint('', '1;33')}PQ question beggar${ESC}[0m`)).toBe(
      'pq question beggar',
    );
    expect(parseQuestHint(`One end of a broken plank sticks up. ${ESC}[1;33mPQ lift plank${ESC}[0m`)).toBe(
      'pq lift plank',
    );
    expect(parseQuestHint(`The ground here has been freshly disturbed. ${ESC}[1;33mPQ dig${ESC}[0m  `)).toBe('pq dig');
    expect(parseQuestHint(`A torn sack jingles. ${ESC}[1;33mPQ search sack${ESC}[0m`)).toBe('pq search sack');
    expect(parseQuestHint(`A cage. ${ESC}[1;33mPQ free Della${ESC}[0m`)).toBe('pq free della');
  });

  it('is the question command when the game prints both forms, "PQ QUESTION x or PQ ASK x", as it has since 2026-12-24', () => {
    const both = (npc: string): string =>
      `A nervous ${npc} beckons you closer. ${ESC}[1;33mPQ QUESTION ${npc}${ESC}[0m or ${ESC}[1;33mPQ ASK ${npc}${ESC}[0m`;
    expect(parseQuestHint(both('tinker'))).toBe('pq question tinker');
    expect(parseQuestHint(`${both('minstrel')}  `)).toBe('pq question minstrel');
  });

  it('never takes PQ ASK as the hint: alone, or after another action, or with more words after it', () => {
    expect(parseQuestHint(`A nervous tinker. ${ESC}[1;33mPQ ASK tinker${ESC}[0m`)).toBeNull();
    expect(parseQuestHint(`A hollow. ${ESC}[1;33mPQ dig${ESC}[0m or ${ESC}[1;33mPQ buy prac${ESC}[0m`)).toBeNull();
    expect(
      parseQuestHint(`A tinker. ${ESC}[1;33mPQ QUESTION tinker${ESC}[0m or ${ESC}[1;33mPQ ASK tinker${ESC}[0m now`),
    ).toBeNull();
  });

  it.each(['33', '0;33', '93'])('takes the yellow written as %s', (code) => {
    expect(parseQuestHint(`A coffer. ${ESC}[${code}mPQ open coffer${ESC}[0m`)).toBe('pq open coffer');
  });

  it('is null for text that is not the hint: no colour, another colour, help text, another verb, words after it (E32)', () => {
    expect(parseQuestHint('One end of a broken plank sticks up. PQ lift plank')).toBeNull();
    expect(parseQuestHint(`A coffer. ${ESC}[1;31mPQ open coffer${ESC}[0m`)).toBeNull();
    expect(parseQuestHint('For example, PQ QUESTION COURIER, PQ MOVE STONES or PQ FREE DELLA.')).toBeNull();
    expect(parseQuestHint(`${ESC}[1;33mPQ buy prac${ESC}[0m`)).toBeNull();
    expect(parseQuestHint(`${ESC}[1;33mPQ dig${ESC}[0m and then rest`)).toBeNull();
    expect(parseQuestHint('')).toBeNull();
  });
});

describe('createColourLines', () => {
  it('gives the whole lines with their colour codes and keeps the unfinished end for the next chunk', () => {
    const lines = createColourLines();
    expect(lines.push(`a ${ESC}[1;33mPQ dig${ESC}[0m\r\nsecond`)).toEqual([`a ${ESC}[1;33mPQ dig${ESC}[0m\r`]);
    expect(lines.push(' line\nthird')).toEqual(['second line']);
    expect(lines.push(' part')).toEqual([]);
    expect(lines.push('\n')).toEqual(['third part']);
  });

  it('forgets the unfinished end when cleared', () => {
    const lines = createColourLines();
    lines.push('half a');
    lines.clear();
    expect(lines.push('line\n')).toEqual(['line']);
  });

  it('does not let an unfinished line grow without end', () => {
    const lines = createColourLines();
    lines.push('x'.repeat(10_000));
    const [first] = lines.push('\n');
    expect(first).toHaveLength(4_000);
  });
});

describe('parseQuestKind', () => {
  it.each([
    ['Elite Find - 200 to 300 QP and gold', { difficulty: 'elite', type: 'find' }],
    ['Normal Find - 100 to 150 QP', { difficulty: 'normal', type: 'find' }],
    ['Hard Bounty - 50 QP', { difficulty: 'hard', type: 'bounty' }],
    [`<100hp 50m 80mv>${' '}Easy Rescue - 5 QP`, { difficulty: 'easy', type: 'rescue' }],
  ])('reads %s', (line, kind) => {
    expect(parseQuestKind(line)).toEqual(kind);
  });

  it('does not read a line that only mentions a quest', () => {
    expect(parseQuestKind('Somebody says Elite Find - is hard')).toBeNull();
    expect(parseQuestKind('Elite Pizza - 3 QP')).toBeNull();
    expect(parseQuestKind('')).toBeNull();
  });
});

describe('isQuestStep and parseUncovered', () => {
  it('knows an Elite step from the Normal quest line', () => {
    expect(isQuestStep('Question the old hermit at An Ice Crystal Cavern in The Venerable Forest.')).toBe(true);
    expect(isQuestStep('Look for the cache at An Ice Crystal Cavern in The Venerable Forest.')).toBe(true);
    expect(isQuestStep("The Royal Taskmaster says 'Look in the general vicinity of The Forest for A Cave!'")).toBe(
      false,
    );
  });

  it('reads the item that was uncovered, and nothing else', () => {
    expect(parseUncovered('You uncover a royal signet ring! Pick it up with GET.')).toBe('a royal signet ring');
    expect(parseUncovered(`${ESC}[1;32mYou uncover the Queen's comb! Pick it up with GET.${ESC}[0m`)).toBe(
      "the queen's comb",
    );
    expect(parseUncovered('You uncover nothing.')).toBeNull();
    expect(parseUncovered('')).toBeNull();
  });
});

describe('what pq info answers about the cooldown and an active quest', () => {
  it('reads "You aren\'t currently on a quest." and "You may request a quest now."', () => {
    expect(isNotOnQuest("You aren't currently on a quest.")).toBe(true);
    expect(isNotOnQuest("<10/10hp 5/5m 20/20mv 3000tnl> You aren't currently on a quest.")).toBe(true);
    expect(isNotOnQuest("You aren't currently on a quest. Honest.")).toBe(false);
    expect(isMayRequestQuest('You may request a quest now.')).toBe(true);
    expect(isMayRequestQuest('You may request a quest now, if you like.')).toBe(false);
  });

  it('reads the end of the wait, and only that line', () => {
    expect(isQuestAgain('You can now quest again.')).toBe(true);
    expect(isQuestAgain("Pokli OOC: 'cool quest changes i may actually quest again'")).toBe(false);
    expect(isQuestAgain('You may quest again in 3 hours.')).toBe(false);
  });

  it.each([
    ['Next quest in 12 min 5 sec.', 12 * 60_000 + 5_000],
    ['Next quest in 0 min 30 sec.', 30_000],
    ['Next quest in 7 sec.', 7_000],
    ['Next quest in 4 min.', 240_000],
    ['Next quest in 1 hour 2 min 3 sec.', 3_600_000 + 120_000 + 3_000],
    [`${ESC}[1;36mNext quest in 2 min 1 sec.${ESC}[0m`, 121_000],
  ])('reads the cooldown in %p', (line, ms) => {
    expect(parseQuestCooldown(line)).toBe(ms);
  });

  it.each([
    'Next quest in soon.',
    'Next quest in .',
    'Next quest in 5 parsecs.',
    'Next quest in 12 min 5 sec',
    'The next quest in 5 min.',
    "You aren't currently on a quest.",
    '',
  ])('reads no cooldown in %p and does not guess', (line) => {
    expect(parseQuestCooldown(line)).toBeNull();
  });

  it('knows the lines only an active quest prints', () => {
    expect(isActiveQuestInfo('Time remaining: 40 min 3 sec.')).toBe(true);
    expect(isActiveQuestInfo('Time left for current quest: 5 Cycles (2 1/2 hours)')).toBe(true);
    expect(isActiveQuestInfo('You can clear this quest without a wait.')).toBe(true);
    expect(isActiveQuestInfo('Clearing now means a 30-minute wait for another quest.')).toBe(true);
    expect(isActiveQuestInfo('Next quest in 3 min 1 sec.')).toBe(false);
  });

  it('reads the item from either form, in lower case, and nothing from other lines', () => {
    expect(parseRecoverItem('Recover the Crown Jewels.')).toBe('the crown jewels');
    expect(parseRecoverItem("Recover the King's sceptre.")).toBe("the king's sceptre");
    expect(parseRecoverItem('You are on a quest to recover the fabled blue diamond shard!')).toBe(
      'the fabled blue diamond shard',
    );
    expect(parseRecoverItem('Recover')).toBeNull();
    expect(parseRecoverItem('Recover the thing and run away from it, fast, now')).toBeNull();
  });
});
