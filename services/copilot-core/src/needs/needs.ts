/**
 * Hunger and thirst: what the game has said about them, and the next command that answers them. The game prints "You are hungry." and
 * "You are thirsty." once per tick while the need lasts (merc-mud update.c gain_condition), so the lines themselves are the trigger.
 *
 * The plan is fixed, not a model's: drink from a fountain here, else eat or drink what is carried, else walk to a fountain or a shop and buy.
 * With no money and no free source it says so once, rests, and stops asking, so it never loops.
 *
 * Pure: feed events in, state out; state and the room's surroundings in, one command out.
 */

import { stripAnsi } from '../color/ansi.js';
import type { FeedEvent } from '../log/reducer.js';

export type NeedKind = 'food' | 'drink';

export interface NeedsState {
  hungry: boolean;
  thirsty: boolean;
  resting: boolean;
  /** A shop refused for lack of money, and no coins have been picked up since. */
  broke: boolean;
  /** Item names the last inventory showed, plus what was bought since; undefined until one was seen. */
  carried: string[] | undefined;
  /** Keywords of drink containers found empty. */
  empty: string[];
  /** Rooms whose shop could not serve. */
  noStock: string[];
  /** The last list a shop showed, and the room it was shown in. */
  offers: { room: string; items: string[] } | undefined;
  /** A command was typed and no game text has arrived since. */
  waiting: boolean;
}

export const INITIAL_NEEDS: NeedsState = {
  hungry: false,
  thirsty: false,
  resting: false,
  broke: false,
  carried: undefined,
  empty: [],
  noStock: [],
  offers: undefined,
  waiting: false,
};

// an inventory line: five spaces, or "( 3) " when several alike are shown as one (act_info.c show_list_to_char)
const CARRIED_LINE = /^(?: {5}|\(\s*\d+\)\s)(.+?)\s*$/;
// a row of a shop's list: "[ 1    12 -- ] a loaf of bread" (act_obj.c do_list)
const OFFER_LINE = /^\[\s*\d+\s+\d+\s+(?:--|\d+)\s*\]\s+(.+?)\s*$/;
const FLAGS = /^(?:\([^)]*\)\s*)+/;

/** An item name as it is compared: without the aura flags the game puts in front, lower case. */
export function itemName(shown: string): string {
  return shown.replace(FLAGS, '').trim().toLowerCase();
}

function without(items: string[] | undefined, name: string): string[] | undefined {
  if (items === undefined) return undefined;
  const at = items.indexOf(name);
  return at < 0 ? items : [...items.slice(0, at), ...items.slice(at + 1)];
}

/** Follows the feed and keeps the needs state. One instance per server; a new login starts it over. */
export class NeedsTracker {
  private current: NeedsState = INITIAL_NEEDS;
  private room = '';
  private lastCommand = '';
  private block: { kind: 'carried' | 'offers'; items: string[] } | undefined;

  get state(): NeedsState {
    return this.current;
  }

  private set(patch: Partial<NeedsState>): void {
    this.current = { ...this.current, ...patch };
  }

  /** What the open list holds so far is already true: a list can arrive in more than one batch. */
  private publish(): void {
    const block = this.block;
    if (block === undefined) return;
    if (block.kind === 'carried') this.set({ carried: [...block.items] });
    else this.set({ offers: { room: this.room, items: [...block.items] } });
  }

  private endBlock(): void {
    this.publish();
    this.block = undefined;
  }

  private cannotServe(): void {
    if (this.room !== '' && !this.current.noStock.includes(this.room)) this.set({ noStock: [...this.current.noStock, this.room] });
  }

  private line(raw: string): void {
    const text = stripAnsi(raw).replace(/\s+$/, '');
    if (this.block !== undefined) {
      // an empty inventory shows 'Nothing.', indented like an item
      const match = (this.block.kind === 'carried' ? CARRIED_LINE : OFFER_LINE).exec(text);
      if (match && match[1] !== 'Nothing.') {
        this.block.items.push(itemName(match[1]));
        return;
      }
      this.endBlock();
    }
    const said = text.trim();
    if (said === 'You are carrying:') this.block = { kind: 'carried', items: [] };
    else if (said === '[Lv Price Qty] Item') this.block = { kind: 'offers', items: [] };
    else if (said === 'You are hungry.') this.set({ hungry: true });
    else if (said === 'You are thirsty.') this.set({ thirsty: true });
    else if (said === 'You are no longer hungry.' || said === 'You are too full to eat more.') this.set({ hungry: false });
    else if (said === 'Your thirst is quenched.' || said === "You're too full to drink more.") this.set({ thirsty: false });
    else if (/^You eat .+\.$/.test(said)) this.set({ hungry: false, carried: without(this.current.carried, itemName(said.slice(8, -1))) });
    else if (/^You drink .+ from .+\.$/.test(said)) this.set({ thirsty: false });
    else if (/^You buy .+ for \d+ silver\.$/.test(said)) {
      const bought = itemName(said.replace(/^You buy (.+?)(?:\[\d+\])? for \d+ silver\.$/, '$1'));
      if (this.current.carried !== undefined) this.set({ carried: [...this.current.carried, bought] });
    } else if (said === 'It is already empty.') {
      const keyword = /^drink\s+(\S+)/i.exec(this.lastCommand)?.[1]?.toLowerCase();
      if (keyword !== undefined && !this.current.empty.includes(keyword)) this.set({ empty: [...this.current.empty, keyword] });
    } else if (said === 'You do not have that item.' || said === "You can't find it.") this.set({ carried: undefined });
    else if (/tells you 'You can't afford /.test(said) || said === "You can't afford it.") this.set({ broke: true });
    else if (said === "You can't buy anything here." || said === "You can't do that here." || /tells you 'I don't sell that/.test(said)) {
      if (/^(?:list|buy)\b/i.test(this.lastCommand)) this.cannotServe();
    } else if (/^You get .*\bcoins?\b/i.test(said)) this.set({ broke: false, noStock: [] });
    else if (/^You (?:rest|sit down.* rest|sit on .* rest|wake up.* rest)/.test(said) || said === 'You are already resting.') this.set({ resting: true });
    else if (/^You (?:stand|wake and stand)\b/.test(said) || said === 'You are already standing.') this.set({ resting: false });
  }

  feed(event: FeedEvent): void {
    switch (event.type) {
      case 'room':
        // back in a room later, its shop is asked again: who serves there may have changed
        if (event.room !== this.room) this.set({ offers: undefined });
        this.room = event.room;
        break;
      case 'login':
        this.current = INITIAL_NEEDS;
        this.lastCommand = '';
        this.block = undefined;
        break;
      case 'session':
        this.current = INITIAL_NEEDS;
        this.room = '';
        this.lastCommand = '';
        this.block = undefined;
        break;
      case 'command':
        this.endBlock();
        this.lastCommand = stripAnsi(event.command).trim();
        this.set({ waiting: true });
        break;
      case 'lines':
        for (const raw of event.lines) this.line(raw);
        this.publish();
        this.set({ waiting: false });
        break;
      default:
        break;
    }
  }
}

export interface Provision {
  /** The short name the game prints, as `itemName` gives it. */
  name: string;
  /** The word that is typed for it. */
  keyword: string;
  kind: NeedKind;
}

/** What is known about the room the character is in and the way to more. */
export interface NeedsWorld {
  room: string;
  /** What an item name stands for; undefined when it is neither food nor drink, or unknown. */
  item: (name: string) => Provision | undefined;
  fountainHere: boolean;
  /** What a shopkeeper in this room has to sell. */
  sellsHere: Provision[];
  /** The first step towards the nearest source (a fountain for drink, or a shop when `shops`), never a room in `skip`. */
  toward: (kind: NeedKind, options: { shops: boolean; skip: readonly string[] }) => string | undefined;
}

export interface NeedStep {
  command: string;
  rationale: string;
}

const SAID: Record<NeedKind, string> = { food: 'hungry', drink: 'thirsty' };
const VERB: Record<NeedKind, string> = { food: 'eat', drink: 'drink' };

/** The next command towards one need, or undefined when nothing within reach answers it. */
function stepFor(kind: NeedKind, state: NeedsState, world: NeedsWorld, carried: string[]): NeedStep | undefined {
  const why = `You are ${SAID[kind]}`;
  if (kind === 'drink' && world.fountainHere) return { command: 'drink', rationale: `${why}: drink from the fountain here.` };
  for (const name of carried) {
    const own = world.item(name);
    if (own?.kind === kind && !(kind === 'drink' && state.empty.includes(own.keyword))) {
      return { command: `${VERB[kind]} ${own.keyword}`, rationale: `${why}: you carry ${own.name}.` };
    }
  }
  const sold = world.sellsHere.filter((p) => p.kind === kind);
  if (!state.broke && sold.length > 0 && !state.noStock.includes(world.room)) {
    if (state.offers?.room !== world.room) return { command: 'list', rationale: `${why} and this is a shop: see what it sells.` };
    const pick = sold.find((p) => state.offers?.items.includes(p.name));
    if (pick) return { command: `buy ${pick.keyword}`, rationale: `${why}: buy ${pick.name}.` };
  }
  const skip = sold.length > 0 ? [...state.noStock, world.room] : state.noStock;
  const step = world.toward(kind, { shops: !state.broke, skip });
  return step === undefined ? undefined : { command: step, rationale: `${why}: walk towards ${kind === 'drink' ? 'water' : 'food'}.` };
}

/**
 * The next command for the needs the game has announced, thirst first. Undefined when there is no need, when the last command is still
 * unanswered, or when nothing is within reach and the character already rests.
 */
export function nextNeedStep(state: NeedsState, world: NeedsWorld): NeedStep | undefined {
  const needs: NeedKind[] = [...(state.thirsty ? (['drink'] as const) : []), ...(state.hungry ? (['food'] as const) : [])];
  if (needs.length === 0 || state.waiting) return undefined;
  if (state.carried === undefined) return { command: 'inventory', rationale: `You are ${SAID[needs[0]]}: see what you carry.` };
  for (const kind of needs) {
    const step = stepFor(kind, state, world, state.carried);
    if (step !== undefined) return step;
  }
  if (state.resting) return undefined;
  const lack = state.broke ? 'no money for a shop and nothing free in reach' : 'nothing to eat or drink in reach';
  return { command: 'rest', rationale: `You are ${needs.map((k) => SAID[k]).join(' and ')} and there is ${lack}: rest.` };
}
