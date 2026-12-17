import type { FeedEvent } from '../log/reducer';
import { INITIAL_NEEDS, NeedsTracker, itemName, nextNeedStep, type NeedsState, type NeedsWorld, type Provision } from './needs';

const said = (...lines: string[]): FeedEvent => ({ type: 'lines', at: 1, lines });
const typed = (command: string): FeedEvent => ({ type: 'command', at: 1, command });
const room = (name: string): FeedEvent => ({ type: 'room', at: 1, room: name, sector: 'inside', exits: [] });

function tracked(...events: FeedEvent[]): NeedsState {
  const tracker = new NeedsTracker();
  for (const event of events) tracker.feed(event);
  return tracker.state;
}

const BREAD: Provision = { name: 'a loaf of bread', keyword: 'bread', kind: 'food' };
const SKIN: Provision = { name: 'a water skin', keyword: 'skin', kind: 'drink' };

const world = (patch: Partial<NeedsWorld> = {}): NeedsWorld => ({
  room: 'The Camp',
  item: (name) => [BREAD, SKIN].find((p) => p.name === name),
  fountainHere: false,
  sellsHere: [],
  toward: () => undefined,
  ...patch,
});

const needs = (patch: Partial<NeedsState>): NeedsState => ({ ...INITIAL_NEEDS, carried: [], ...patch });

describe('NeedsTracker', () => {
  it('reads hunger and thirst, and their end', () => {
    expect(tracked(said('\u001b[0;32mYou are hungry.\u001b[0m', 'You are thirsty.'))).toMatchObject({ hungry: true, thirsty: true });
    expect(tracked(said('You are hungry.', 'You are thirsty.'), said('You are no longer hungry.', 'Your thirst is quenched.'))).toMatchObject({ hungry: false, thirsty: false });
    expect(tracked(said('You are hungry.', 'You are thirsty.'), said('You are too full to eat more.', "You're too full to drink more."))).toMatchObject({ hungry: false, thirsty: false });
    expect(tracked(said('You are thirsty.'), said('You drink water from a water skin.'))).toMatchObject({ thirsty: false });
  });

  it('reads an inventory, counted and flagged items included, until a line that is not an item', () => {
    const state = tracked(typed('inventory'), said('You are carrying:', '     A loaf of bread', '( 2) (Glowing) a water skin', '', '     not an item'));
    expect(state.carried).toEqual(['a loaf of bread', 'a water skin']);
  });

  it('keeps an inventory open across batches and ends it at the next command', () => {
    const tracker = new NeedsTracker();
    tracker.feed(said('You are carrying:', '     a loaf of bread'));
    expect(tracker.state.carried).toEqual(['a loaf of bread']);
    tracker.feed(said('     a water skin'));
    expect(tracker.state.carried).toEqual(['a loaf of bread', 'a water skin']);
    tracker.feed(typed('look'));
    tracker.feed(said('     a shiny thing'));
    expect(tracker.state.carried).toEqual(['a loaf of bread', 'a water skin']);
  });

  it('reads an empty inventory', () => {
    expect(tracked(said('You are carrying:', '     Nothing.')).carried).toEqual([]);
    expect(tracked(said('You are carrying:', 'Nothing.')).carried).toEqual([]);
  });

  it('follows what is eaten and bought', () => {
    const carrying = said('You are carrying:', '     a loaf of bread', '');
    expect(tracked(carrying, said('You are hungry.', 'You eat a loaf of bread.'))).toMatchObject({ hungry: false, carried: [] });
    expect(tracked(carrying, said('You eat a pie.')).carried).toEqual(['a loaf of bread']);
    expect(tracked(carrying, said('You buy a water skin for 12 silver.')).carried).toEqual(['a loaf of bread', 'a water skin']);
    expect(tracked(carrying, said('You buy a loaf of bread[2] for 24 silver.')).carried).toEqual(['a loaf of bread', 'a loaf of bread']);
    // nothing is invented before an inventory was seen
    expect(tracked(said('You buy a water skin for 12 silver.', 'You eat a loaf of bread.')).carried).toBeUndefined();
  });

  it('forgets the inventory when the game says an item is not there', () => {
    const carrying = said('You are carrying:', '     a loaf of bread', '');
    expect(tracked(carrying, said('You do not have that item.')).carried).toBeUndefined();
    expect(tracked(carrying, said("You can't find it.")).carried).toBeUndefined();
  });

  it('remembers an empty container by the word typed for it', () => {
    expect(tracked(typed('drink skin'), said('It is already empty.')).empty).toEqual(['skin']);
    expect(tracked(typed('drink skin'), said('It is already empty.'), typed('drink skin'), said('It is already empty.')).empty).toEqual(['skin']);
    expect(tracked(typed('look'), said('It is already empty.')).empty).toEqual([]);
  });

  it('reads a shop list with the room it was shown in', () => {
    const state = tracked(room('The Camp'), typed('list'), said('[Lv Price Qty] Item', '[ 1    12 -- ] a loaf of bread', '[ 1    40  3 ] a water skin', '', 'x'));
    expect(state.offers).toEqual({ room: 'The Camp', items: ['a loaf of bread', 'a water skin'] });
  });

  it('forgets a shop list once the character has been elsewhere', () => {
    const listed = [room('The Camp'), said('[Lv Price Qty] Item', '[ 1    12 -- ] a loaf of bread')];
    expect(tracked(...listed, room('The Camp')).offers).toBeDefined();
    expect(tracked(...listed, room('A Trail'), room('The Camp')).offers).toBeUndefined();
  });

  it('notes a lack of money until coins are picked up', () => {
    expect(tracked(said("A road-worn merchant tells you 'You can't afford to buy a loaf of bread'.")).broke).toBe(true);
    expect(tracked(said("You can't afford it.")).broke).toBe(true);
    expect(tracked(said("You can't afford it."), said('You get some silver coins.')).broke).toBe(false);
  });

  it('notes a room whose shop cannot serve, only after list or buy', () => {
    expect(tracked(room('The Camp'), typed('list'), said("You can't buy anything here.")).noStock).toEqual(['The Camp']);
    expect(tracked(room('The Camp'), typed('buy bread'), said("A merchant tells you 'I don't sell that -- try 'list''."), typed('list'), said("You can't do that here.")).noStock).toEqual(['The Camp']);
    expect(tracked(room('The Camp'), typed('enter'), said("You can't do that here.")).noStock).toEqual([]);
    expect(tracked(typed('list'), said("You can't buy anything here.")).noStock).toEqual([]);
  });

  it('follows resting and standing', () => {
    for (const line of ['You rest.', 'You sit down at a bench and rest.', 'You sit on a bench and rest.', 'You wake up and start resting.', 'You are already resting.']) {
      expect(tracked(said(line)).resting).toBe(true);
    }
    for (const line of ['You stand up.', 'You wake and stand up.', 'You are already standing.']) {
      expect(tracked(said('You rest.'), said(line)).resting).toBe(false);
    }
  });

  it('waits for the answer of a command', () => {
    expect(tracked(typed('inventory')).waiting).toBe(true);
    expect(tracked(typed('inventory'), said('You are carrying:')).waiting).toBe(false);
  });

  it('starts over at a new login or connection, and ignores other events', () => {
    const hungry = said('You are hungry.');
    expect(tracked(hungry, { type: 'login', at: 2, name: 'Someone' })).toEqual(INITIAL_NEEDS);
    expect(tracked(hungry, { type: 'session', at: 2, state: 'closed' })).toEqual(INITIAL_NEEDS);
    expect(tracked(hungry, { type: 'vitals', at: 2, vitals: { hp: 1, maxHp: 1, mana: 1, maxMana: 1, move: 1, maxMove: 1 }, inFight: false }).hungry).toBe(true);
  });

  it('compares item names without flags or case', () => {
    expect(itemName('(Glowing) (Humming) A Water Skin ')).toBe('a water skin');
  });
});

describe('nextNeedStep', () => {
  it('says nothing without a need or while a command is unanswered', () => {
    expect(nextNeedStep(needs({}), world())).toBeUndefined();
    expect(nextNeedStep(needs({ hungry: true, waiting: true }), world())).toBeUndefined();
  });

  it('looks at the inventory first', () => {
    expect(nextNeedStep(needs({ hungry: true, carried: undefined }), world())?.command).toBe('inventory');
  });

  it('eats and drinks what is carried, thirst first', () => {
    const carried = ['a lantern', 'a loaf of bread', 'a water skin'];
    expect(nextNeedStep(needs({ hungry: true, carried }), world())).toEqual({ command: 'eat bread', rationale: 'You are hungry: you carry a loaf of bread.' });
    expect(nextNeedStep(needs({ hungry: true, thirsty: true, carried }), world())?.command).toBe('drink skin');
  });

  it('prefers a fountain in the room, and passes over an empty container', () => {
    expect(nextNeedStep(needs({ thirsty: true, carried: ['a water skin'] }), world({ fountainHere: true }))?.command).toBe('drink');
    expect(nextNeedStep(needs({ thirsty: true, carried: ['a water skin'], empty: ['skin'] }), world())?.command).toBe('rest');
  });

  it('lists a shop, then buys what the list shows', () => {
    const shop = world({ sellsHere: [SKIN, BREAD] });
    expect(nextNeedStep(needs({ hungry: true }), shop)?.command).toBe('list');
    const listed = needs({ hungry: true, offers: { room: 'The Camp', items: ['a loaf of bread'] } });
    expect(nextNeedStep(listed, shop)?.command).toBe('buy bread');
    expect(nextNeedStep(needs({ hungry: true, offers: { room: 'Elsewhere', items: [] } }), shop)?.command).toBe('list');
  });

  it('goes elsewhere when the list lacks it or the shop could not serve', () => {
    const skipped: (readonly string[])[] = [];
    const shop = world({
      sellsHere: [BREAD],
      toward: (_kind, options) => {
        skipped.push(options.skip);
        return 'north';
      },
    });
    expect(nextNeedStep(needs({ hungry: true, offers: { room: 'The Camp', items: [] } }), shop)?.command).toBe('north');
    expect(nextNeedStep(needs({ hungry: true, noStock: ['The Camp'] }), shop)?.command).toBe('north');
    expect(skipped).toEqual([['The Camp'], ['The Camp', 'The Camp']]);
  });

  it('walks towards a source, and towards free water only when broke', () => {
    const asked: boolean[] = [];
    const away = world({
      sellsHere: [BREAD],
      toward: (kind, options) => {
        asked.push(options.shops);
        return kind === 'drink' ? 'west' : undefined;
      },
    });
    expect(nextNeedStep(needs({ thirsty: true }), away)).toEqual({ command: 'west', rationale: 'You are thirsty: walk towards water.' });
    expect(nextNeedStep(needs({ thirsty: true, broke: true }), away)?.rationale).toContain('water');
    expect(asked).toEqual([true, false]);
  });

  it('serves hunger when thirst cannot be served', () => {
    expect(nextNeedStep(needs({ hungry: true, thirsty: true, carried: ['a loaf of bread'] }), world())?.command).toBe('eat bread');
  });

  it('rests once when nothing is in reach, then says nothing', () => {
    expect(nextNeedStep(needs({ hungry: true, broke: true }), world({ sellsHere: [BREAD] }))).toEqual({
      command: 'rest',
      rationale: 'You are hungry and there is no money for a shop and nothing free in reach: rest.',
    });
    expect(nextNeedStep(needs({ hungry: true, thirsty: true }), world())?.rationale).toBe('You are thirsty and hungry and there is nothing to eat or drink in reach: rest.');
    expect(nextNeedStep(needs({ hungry: true, resting: true }), world())).toBeUndefined();
  });
});
