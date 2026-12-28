// The condition the game reports for a target ("Vorn has quite a few wounds.") marks how much of their life is left. The damage
// it takes to get through one band, divided by the band's width, is an estimate of their whole life that healing outside the
// band cannot inflate. The percentages are the ones the game client uses (features/combat/opponent-buckets.ts).

/** From full health (0) to awful (6). */
const PHRASES = [
  'is in excellent condition.',
  'has a few scratches.',
  'has some small wounds and bruises.',
  'has quite a few wounds.',
  'has some big nasty wounds and scratches.',
  'looks pretty hurt.',
  'is in awful condition.',
];
/** Share of life each band covers. Full health has none, and the awful band ends in death, so neither is measured. */
const WIDTHS = [0, 0.1, 0.15, 0.25, 0.2, 0.15];
/** Players heal little while barely hurt, more from "big nasty wounds" on, and in earnest when pretty hurt. */
export const BAND_WEIGHTS = [0, 4, 4, 4, 2, 1, 4, 2];
/** The arena's name colours are measured like bands (arena.ts): white to yellow is dependable, yellow to red less so. */
export const ARENA_WHITE_BAND = 6;
export const ARENA_YELLOW_BAND = 7;

/** A reading is left out when drains give back more than this share of the damage in it. */
export const MOST_DRAINED = 0.5;

export type BandEvent = { band: number } | { damage: number } | { heal: number };
/** The band measured, and the whole life it implies. */
export type BandReading = [band: number, base: number];

/** A condition line about one capitalised name. */
export function conditionLine(text: string): { name: string; band: number } | null {
  const name = /^([A-Z][A-Za-z']{1,20}) /.exec(text)?.[1];
  if (name === undefined) return null;
  const band = bandOf(text, name);
  return band === null ? null : { name, band };
}

/** The band a condition line reports for `name`, or null when it is not one. */
export function bandOf(text: string, name: string): number | null {
  const band = PHRASES.findIndex((phrase) => text === `${name} ${phrase}`);
  return band < 0 ? null : band;
}

/**
 * The events of one fight, oldest first. A band is measured only when it was entered from the one above and left for the
 * one below; a condition that improves was healed, and the stretch it interrupts is not measured.
 */
export function readBands(events: readonly BandEvent[], fromFull: boolean): BandReading[] {
  const readings: BandReading[] = [];
  let total = 0;
  let healed = 0;
  let band: number | null = fromFull ? 0 : null;
  let entry: { band: number; total: number; healed: number } | null = null;
  for (const event of events) {
    if ('damage' in event) {
      total += event.damage;
      continue;
    }
    if ('heal' in event) {
      healed += event.heal;
      continue;
    }
    if (band !== null && event.band < band) entry = null;
    else if (band !== null && event.band > band) {
      const next = event.band === band + 1;
      if (next && entry && entry.band === band) {
        const damage = total - entry.total;
        const drained = healed - entry.healed;
        // drains that undo most of the damage leave a remainder too small to scale up
        if (damage > 0 && drained <= damage * MOST_DRAINED)
          readings.push([band, Math.round((damage - drained) / WIDTHS[band])]);
      }
      entry = next ? { band: event.band, total, healed } : null;
    }
    band = event.band;
  }
  return readings;
}
