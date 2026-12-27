// Follows, forward, each name whose condition is being reported, so that band readings count even when nobody is defeated.
// A stretch ends at full health, after too long without a mention, or with the log. One that ends in a defeat is dropped here:
// the walk back from that defeat (extract.ts) reads the same lines.

import { createHash } from 'node:crypto';
import { WEAPON_FLAG_DAMAGE } from '@shatteredarchive/combat-text';
import { conditionLine, readBands, type BandEvent } from './bands.js';
import type { Fight } from './extract.js';
import { GAP_LINES, VAMPIRIC_HEAL } from './limits.js';
import { PROC_RE, flagValue, hitOn, isMixed, middle } from './lines.js';

interface Stretch {
  events: BandEvent[];
  evidence: string[];
  maxima: number[];
  fromFull: boolean;
  /** The line that last mentioned the name. */
  seen: number;
}

const open = (fromFull: boolean, seen: number): Stretch => ({ events: [], evidence: [], maxima: [], fromFull, seen });

function finish(name: string, stretch: Stretch): Fight[] {
  const bands = readBands(stretch.events, stretch.fromFull);
  if (bands.length === 0 || isMixed(stretch.maxima)) return [];
  return [
    {
      name,
      lo: null,
      hi: null,
      absorbed: Math.round(stretch.events.reduce((sum, event) => sum + ('damage' in event ? event.damage : 0), 0)),
      bands,
      fingerprint: createHash('sha256').update([name, ...stretch.evidence].join('\n')).digest('hex'),
    },
  ];
}

export class StretchTracker {
  private readonly stretches = new Map<string, Stretch>();
  private line = 0;

  push(text: string, maxHp: number | null, healed: string | null): Fight[] {
    this.line++;
    const ended: Fight[] = [];
    for (const [name, stretch] of this.stretches) {
      if (this.line - stretch.seen > GAP_LINES + 1) {
        ended.push(...finish(name, stretch));
        this.stretches.delete(name);
        continue;
      }
      if (maxHp !== null) stretch.maxima.push(maxHp);
      if (healed === name) {
        stretch.events.push({ heal: VAMPIRIC_HEAL });
        stretch.evidence.push(text);
      }
      if (!text.includes(name)) continue;
      stretch.seen = this.line;
      if (text === `${name} is DEAD!!`) this.stretches.delete(name);
      else this.take(name, stretch, text);
    }
    const report = conditionLine(text);
    if (!report) return ended;
    let stretch = this.stretches.get(report.name);
    // full health after damage: that fight is over and the next one starts from a known point
    if (report.band === 0 && stretch?.events.some((event) => 'damage' in event)) {
      ended.push(...finish(report.name, stretch));
      stretch = undefined;
    }
    if (!stretch) {
      stretch = open(report.band === 0, this.line);
      this.stretches.set(report.name, stretch);
    }
    stretch.events.push({ band: report.band });
    stretch.evidence.push(text);
    return ended;
  }

  flush(): Fight[] {
    const ended = [...this.stretches].flatMap(([name, stretch]) => finish(name, stretch));
    this.stretches.clear();
    return ended;
  }

  private take(name: string, stretch: Stretch, text: string): void {
    const flag = flagValue(text, name);
    const range = flag > 0 ? null : hitOn(text, name);
    if (flag === 0 && !range) return;
    stretch.events.push({ damage: flag || (PROC_RE.test(text) ? WEAPON_FLAG_DAMAGE.flash : middle(range!)) });
    stretch.evidence.push(text);
  }
}
