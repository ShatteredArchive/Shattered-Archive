// Arena logs show no condition lines, but colour each fighter's name by the life they have left: white for the top third,
// yellow for the middle, red below. The damage it takes to get through a third, times three, is their whole life. The thirds
// were inferred, not documented: at the two colour changes, fighters with good cards had about 64% and 28% of it left.

import { createHash } from 'node:crypto';
import { DrainLedger, WEAPON_FLAG_DAMAGE, stripAnsi } from '@shatteredarchive/combat-text';
import { cleanLine } from '../sources/read-lines.js';
import { ARENA_WHITE_BAND, ARENA_YELLOW_BAND, MOST_DRAINED, type BandReading } from './bands.js';
import type { Fight } from './extract.js';
import { VAMPIRIC_HEAL } from './limits.js';
import { PROC_RE, flagValue, hitOn, middle } from './lines.js';

/** A name in bold white, yellow or red. */
const NAME_RE = /\x1b\[1;(37|33|31)m([A-Z][A-Za-z']{1,20})\x1b/g;
const LEVELS: Record<string, number> = { '37': 0, '33': 1, '31': 2 };
const BAND_OF_LEVEL = [ARENA_WHITE_BAND, ARENA_YELLOW_BAND];
/** A third of the whole life. */
const WIDTH = 1 / 3;

interface Fighter {
  level: number;
  damage: number;
  healed: number;
  /** Where the current colour began, when it was entered from the one above (or the fight's start). */
  entry: { damage: number; healed: number } | null;
  readings: BandReading[];
  evidence: string[];
}

export class ArenaExtractor {
  private readonly fighters = new Map<string, Fighter>();
  private drains = new DrainLedger();
  /** Nothing before the first "GO!!!" is counted: without it the damage already done is unknown. */
  private started = false;

  /** Takes one line as logged, colour codes and all; returns the fights it ends. */
  push(raw: string): Fight[] {
    const text = cleanLine(raw);
    if (text === 'GO!!!') {
      const ended = this.flush();
      this.started = true;
      return ended;
    }
    if (!this.started) return [];
    for (const match of raw.matchAll(NAME_RE)) this.colour(match[2], LEVELS[match[1]], text);
    const healed = this.drains.push(text);
    for (const [name, fighter] of this.fighters) {
      if (healed === name) {
        fighter.healed += VAMPIRIC_HEAL;
        fighter.evidence.push(text);
      }
      if (!text.includes(name)) continue;
      const flag = flagValue(text, name);
      const range = flag > 0 ? null : hitOn(text, name);
      if (flag === 0 && !range) continue;
      fighter.damage += flag || (PROC_RE.test(text) ? WEAPON_FLAG_DAMAGE.flash : middle(range!));
      fighter.evidence.push(text);
    }
    return [];
  }

  /** The fight in progress, ended: one result for each fighter with a reading. */
  flush(): Fight[] {
    const ended = [...this.fighters].flatMap(([name, fighter]) =>
      fighter.readings.length === 0
        ? []
        : [
            {
              name,
              lo: null,
              hi: null,
              absorbed: Math.round(fighter.damage),
              bands: fighter.readings,
              fingerprint: createHash('sha256').update([name, ...fighter.evidence].join('\n')).digest('hex'),
            },
          ],
    );
    this.fighters.clear();
    this.drains = new DrainLedger();
    this.started = false;
    return ended;
  }

  private colour(name: string, level: number, text: string): void {
    let fighter = this.fighters.get(name);
    if (!fighter) {
      // first seen already hurt: the start of that colour was missed
      fighter = { level, damage: 0, healed: 0, entry: level === 0 ? { damage: 0, healed: 0 } : null, readings: [], evidence: [] };
      this.fighters.set(name, fighter);
      return;
    }
    if (level === fighter.level) return;
    const next = level === fighter.level + 1;
    if (next && fighter.entry) {
      const damage = fighter.damage - fighter.entry.damage;
      const drained = fighter.healed - fighter.entry.healed;
      if (damage > 0 && drained <= damage * MOST_DRAINED) {
        fighter.readings.push([BAND_OF_LEVEL[fighter.level], Math.round((damage - drained) / WIDTH)]);
        fighter.evidence.push(text);
      }
    }
    // a colour that improves was healed, and the stretch it interrupts is not measured
    fighter.entry = next ? { damage: fighter.damage, healed: fighter.healed } : null;
    fighter.level = level;
  }
}
