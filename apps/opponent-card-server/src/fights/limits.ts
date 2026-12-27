// The numbers of the estimation rules. Changing how a fight is read (not only how fights combine) must raise RULES_VERSION,
// which makes the next scan read every log again.

export const RULES_VERSION = 8;

// Measured on the log owner's own prompts (docs/game/opponent-card.md). Neither is flat: these are the averages.
// shared with the log viewer: the two must score a drain alike (bump RULES_VERSION when they change)
export { VAMPIRIC_DAMAGE, VAMPIRIC_HEAL } from '@shatteredarchive/combat-text';

/** Lines that do not mention the name before the walk back gives up on the fight. */
export const GAP_LINES = 400;
/** How many lines a log reader keeps to walk back through. */
export const BUFFER_LINES = 4000;
/** The killing hit must be within this many lines before the death line, or the upper bound is unknown. */
export const KILLING_HIT_LINES = 5;

// A fight is out of range only when it is far above the other fights AND above what players usually have (about 1500-2500 HP,
// which gear and special effects can exceed, so this is never a limit on its own).
export const OUTLIER_FACTOR = 1.5;
export const OUTLIER_LOW_HP = 2500;
export const OUTLIER_HIGH_HP = 3000;
/** Two out-of-range fights this close in their lower bound are a real boost, not healing. */
export const AGREE_WITHIN = 0.15;
/** With fewer fights than this there is no median worth judging against. */
export const MIN_FIGHTS_TO_FLAG = 3;

/**
 * An illusion or decoy breaks after a hit or two and reads as a whole life of a few hundred HP (seen: 75 to 306, with nothing
 * between that and 660). Readings below this are dropped when the player has enough larger ones; a real low-level character,
 * whose readings are all small, keeps them.
 */
export const DECOY_BELOW = 500;
export const DECOY_NEEDS_LARGER = 3;
