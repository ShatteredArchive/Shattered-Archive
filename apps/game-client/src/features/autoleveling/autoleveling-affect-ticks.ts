// apps/game-client/src/features/autoleveling/autoleveling-affect-ticks.ts

/**
 * The active affects and how many ticks each has left: fed by the game's affect messages and counted down on each tick. Pure.
 * Names are matched trimmed and lowercased. A negative duration is permanent.
 */

/** An affect as the game reports it (`n` name, `d` ticks left). Anything else in the message is ignored. */
export interface AffectReading {
  n?: unknown;
  d?: unknown;
}

export const affectKey = (name: unknown): string =>
  String(name ?? '')
    .trim()
    .toLowerCase();

/** The longer of two durations. A permanent one outlasts any counted one; one that cannot be read counts as permanent. */
const longer = (a: number, b: number) => (a < 0 || b < 0 ? -1 : Math.max(a, b));

const durationOf = (d: unknown) => (typeof d === 'number' && Number.isFinite(d) ? d : -1);

export class AffectTicks {
  private readonly left = new Map<string, number>();

  /** A full list from the game replaces everything. Several entries for one name (one per modifier) keep the longest. */
  trueup(list: readonly (AffectReading | null | undefined)[]): void {
    this.left.clear();
    for (const a of list) this.add(a);
  }

  /** An added affect. Returns its key, or null for a message without a name. */
  add(a: AffectReading | null | undefined): string | null {
    const key = affectKey(a?.n);
    if (!key) return null;
    const d = durationOf(a?.d);
    const have = this.left.get(key);
    this.left.set(key, have === undefined ? d : longer(have, d));
    return key;
  }

  remove(name: unknown): void {
    this.left.delete(affectKey(name));
  }

  /** One game tick passed. A duration at 0 stays there: only the game removes an affect. */
  tick(): void {
    for (const [key, d] of this.left) if (d > 0) this.left.set(key, d - 1);
  }

  clear(): void {
    this.left.clear();
  }

  has(key: string): boolean {
    return this.left.has(key);
  }

  get size(): number {
    return this.left.size;
  }

  /** Whether the affect is wanted again: absent, or with `atTicks`, no more than that many ticks left and not permanent. */
  isDue(key: string, atTicks?: number): boolean {
    const d = this.left.get(key);
    if (d === undefined) return true;
    return atTicks !== undefined && d >= 0 && d <= atTicks;
  }
}
