// Reads cleaned log lines one by one and, at each defeat of a single capitalised name, walks back through the fight to bound the
// life the loser had. Condition reports are followed forward as well (stretches.ts), so a fight nobody lost still counts. A shadow ("<name>'s shadow") has two words, so its defeat and the hits on it never count for its owner.

import { createHash } from 'node:crypto';
import { WEAPON_FLAG_DAMAGE, DrainLedger } from '@shatteredarchive/combat-text';
import { bandOf, readBands, type BandEvent, type BandReading } from './bands.js';
import { BUFFER_LINES, GAP_LINES, KILLING_HIT_LINES, VAMPIRIC_HEAL } from './limits.js';
import { PROC_RE, flagValue, hitOn, isMixed, middle } from './lines.js';
import { StretchTracker } from './stretches.js';

export interface Fight {
  name: string;
  /** The loser had at least this much life; null when nobody was defeated (only the condition reports count). */
  lo: number | null;
  /** And at most this much; null when the log does not say (no killing hit seen, or a hit with no upper limit). */
  hi: number | null;
  /** All the damage seen on the loser, healed or not, at the middle of each damage word's range. */
  absorbed: number;
  /** The whole life each condition band implies (fights/bands.ts). */
  bands: BandReading[];
  /** Equal for the same fight read from two logs. */
  fingerprint: string;
}

const DEATH_RE = /^([A-Z][A-Za-z']{1,20}) is DEAD!!$/;
const PROMPT_MAX_HP_RE = /^<\d+\/(\d+)hp/;

interface Line {
  text: string;
  /** The reader's own max HP at the prompt, when the line is a prompt. */
  maxHp: number | null;
  /** Who a vampiric drain on this line healed. */
  healed: string | null;
}

/** The text of a prompt line is what follows the prompt and its bracketed parts. */
const PROMPT_RE = /^<\d+\/\d+hp[^>]*>(?:\s*\[[^\]]*\])*\s*/;

interface Hit {
  min: number;
  max: number;
  at: number;
}

export class FightExtractor {
  private lines: Line[] = [];
  private readonly stretches = new StretchTracker();
  private readonly drains = new DrainLedger();

  /** Takes one cleaned line; returns the fights it ends: a usable defeat, or a followed stretch with a band reading. */
  push(raw: string): Fight[] {
    const prompt = PROMPT_MAX_HP_RE.exec(raw);
    const text = prompt ? raw.replace(PROMPT_RE, '') : raw;
    const death = DEATH_RE.exec(text);
    const fight = death ? this.walkBack(death[1]) : null;
    const maxHp = prompt ? Number(prompt[1]) : null;
    const healed = this.drains.push(text);
    const ended = this.stretches.push(text, maxHp, healed);
    this.lines.push({ text, maxHp, healed });
    if (this.lines.length > BUFFER_LINES * 2) this.lines = this.lines.slice(-BUFFER_LINES);
    return fight ? [...ended, fight] : ended;
  }

  /** The stretches still open when a log ends. */
  flush(): Fight[] {
    return this.stretches.flush();
  }

  private walkBack(name: string): Fight | null {
    const end = this.lines.length;
    const hits: Hit[] = [];
    const flags: number[] = [];
    const maxima: number[] = [];
    const evidence: string[] = [];
    const events: BandEvent[] = [];
    let fromFull = false;
    let heal = 0;
    let gap = 0;
    for (let at = end - 1; at >= Math.max(0, end - BUFFER_LINES); at--) {
      const { text, maxHp, healed } = this.lines[at];
      if (maxHp !== null) maxima.push(maxHp);
      // the line names the victim, not the one healed, so this comes before the name check
      if (healed === name) {
        heal += VAMPIRIC_HEAL;
        events.push({ heal: VAMPIRIC_HEAL });
        evidence.push(text);
      }
      if (!text.includes(name)) {
        if (++gap > GAP_LINES) break;
        continue;
      }
      gap = 0;
      // an earlier defeat or full health is where this fight began
      if (text === `${name} is DEAD!!`) break;
      if (text === `${name} is in excellent condition.`) {
        fromFull = true;
        break;
      }
      // the life after a withstand-death revival is not the life the player has: leave the whole segment out
      if (text.startsWith(`${name} shudders and rises to `)) return null;
      const band = bandOf(text, name);
      if (band !== null) {
        events.push({ band });
        continue;
      }
      const flag = flagValue(text, name);
      if (flag > 0) {
        flags.push(flag);
        events.push({ damage: flag });
        evidence.push(text);
        continue;
      }
      const range = hitOn(text, name);
      if (!range) continue;
      evidence.push(text);
      if (PROC_RE.test(text)) {
        flags.push(WEAPON_FLAG_DAMAGE.flash);
        events.push({ damage: WEAPON_FLAG_DAMAGE.flash });
        continue;
      }
      hits.push({ ...range, at });
      events.push({ damage: middle(range) });
    }
    if (hits.length === 0 || isMixed(maxima)) return null;

    // walking backwards, the first hit found is the last one dealt
    const killing = end - hits[0].at <= KILLING_HIT_LINES ? hits[0] : null;
    const before = killing ? hits.slice(1) : hits;
    const lo = Math.max(1, before.reduce((sum, hit) => sum + hit.min, 0) + flags.length + 1 - heal);
    const most = hits.reduce((sum, hit) => sum + hit.max, 0) + flags.reduce((sum, value) => sum + value * 2, 0);
    const hi = Math.max(lo, most - heal);
    return {
      name,
      lo,
      hi: killing && Number.isFinite(hi) ? hi : null,
      absorbed: Math.round(events.reduce((sum, event) => sum + ('damage' in event ? event.damage : 0), 0)),
      bands: readBands(events.reverse(), fromFull),
      fingerprint: createHash('sha256')
        .update([name, ...evidence.reverse()].join('\n'))
        .digest('hex'),
    };
  }
}
