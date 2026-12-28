import { QUEST_DEFAULTS } from './questConfig';
import { QUEST_SETTINGS_FIELDS } from './questSettingsSchema';
import {
  countdownText,
  homeLine,
  profileLine,
  gemStoreLine,
  homeSourceText,
  QUEST_TABS,
  refusalText,
  stateText,
  TAB_SETTINGS,
} from './questWindowModel';

describe('the tabs and their settings', () => {
  it('puts every setting of the schema in exactly one tab', () => {
    const all = Object.values(TAB_SETTINGS).flat();
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(Object.keys(QUEST_DEFAULTS).sort());
    expect(QUEST_SETTINGS_FIELDS.map((f) => f.key).sort()).toEqual([...all].sort());
  });

  it('lists the six tabs, the run tab first', () => {
    expect(QUEST_TABS.map((t) => t.id)).toEqual(['run', 'types', 'routes', 'shopping', 'safety', 'stats']);
  });
});

describe('the home location choices', () => {
  it('lists Automatic first and then every home by name, alphabetically', () => {
    const field = QUEST_SETTINGS_FIELDS.find((f) => f.key === 'homeLocation');
    const labels = (field?.type === 'select' ? field.options : []).map((o) => o.label);
    expect(labels).toEqual(['Automatic', 'Darkonin', 'Shadow', 'Thaxanos', 'Verminasia', 'Wargar']);
  });
});

describe('the words in the header', () => {
  it('says where the home came from', () => {
    expect(homeSourceText('choice')).toBe('your choice');
    expect(homeSourceText('affiliation')).toBe('from your clan or kingdom');
    expect(homeSourceText('recall-guess')).toBe('from your recall room, a guess');
    expect(homeSourceText('user-default')).toBe('your default home');
  });

  it('names the home with its source, or says to choose one', () => {
    expect(homeLine({ home: 'shadow', source: 'affiliation' })).toBe('Shadow (from your clan or kingdom)');
    expect(homeLine({ home: null })).toBe('No home known: choose one in the Routes tab');
  });

  it('says what is known of the character, and that nothing is when so', () => {
    expect(profileLine(null)).toBe('not seen yet');
    expect(profileLine({ level: null, className: null, raceName: null })).toBe('not seen yet');
    expect(profileLine({ level: 42, className: 'Cleric', raceName: 'Dwarf' })).toBe('level 42 Dwarf Cleric');
    expect(profileLine({ level: 7, className: null, raceName: null })).toBe('level 7');
    expect(profileLine({ level: null, className: 'Cleric', raceName: null })).toBe('Cleric');
  });

  it('gives a reason for every refusal of a start', () => {
    expect(refusalText('not-in-game')).toMatch(/character/);
    expect(refusalText('already-running')).toMatch(/running/i);
    expect(refusalText('held')).toMatch(/stopped/i);
    expect(refusalText('guide-off')).toMatch(/Guide me for quests/);
    expect(refusalText('no-home')).toMatch(/home/);
  });
});

describe('the countdown to the next quest', () => {
  it('is unknown when the game has not said', () => {
    expect(countdownText(null, 1000)).toBe('unknown');
  });
  it('counts seconds, then minutes and seconds', () => {
    expect(countdownText(31_000, 1000)).toBe('30 s');
    expect(countdownText(1000 + 125_000, 1000)).toBe('2 min 5 s');
  });
  it('ends at zero with now, and does not go negative', () => {
    expect(countdownText(1000, 1000)).toBe('now');
    expect(countdownText(500, 1000)).toBe('now');
  });
});

describe('the state sentence', () => {
  it('says stopped when the bot is not running whatever the engine state was', () => {
    expect(stateText('turning-in', false)).toBe('Stopped');
  });
  it('says running, with the state when it is not idle', () => {
    expect(stateText('idle', true)).toBe('Running');
    expect(stateText('turning-in', true)).toBe('Running: turning in');
  });
});

describe('the gem store line', () => {
  it('says the way is known for a home that has one', () => {
    expect(gemStoreLine('shadow')).toMatch(/Shadow: the way is known/);
  });
  it('says there is no stop for a home with none, and how to add one', () => {
    expect(gemStoreLine('wargar')).toMatch(/none set, so there is no stop/);
    expect(gemStoreLine('wargar')).toMatch(/Task master to the gem store/);
  });
  it('says when no home is known', () => {
    expect(gemStoreLine(null)).toBe('Gem store: no home is known yet.');
  });
});
