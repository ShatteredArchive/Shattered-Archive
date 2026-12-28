// apps/game-client/src/features/worldmap/route/gateHints.ts
//
// Words what the site has seen of gates, portals and nexuses aimed at an area's gateposts (GET /api/agent/areas `gateRules`, counted by the owner's
// game-log job). They are SIGHTINGS, not the game's rules, so the wording says only as much as the evidence does (MAPID-11): one or two casts that
// worked are told as things that happened ("has worked here once"), and only from GATE_PLAIN_AT successes on is it told as how it goes ("works here
// from ..."). Nothing is said when no cast worked, or when the site says nothing. Nothing here searches or routes: it is text.

import type { AgentGateRules } from '../api';

/** Casts that worked before the wording stops being "has worked here N times" and says "works here from ...". */
export const GATE_PLAIN_AT = 3;

const MAX_SECTORS_NAMED = 3;

/** The room a cast was made from, as a player says it: "the ocean", "water", "the air", else "a forest room". */
function placeOf(sector: string): string {
  const name = sector.trim().toLowerCase();
  if (name === 'ocean') return 'the ocean';
  if (name === 'swim' || name === 'water') return 'water';
  if (name === 'air') return 'the air';
  return `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} room`;
}

/** "a", "a and b", "a, b and c". */
function joined(items: readonly string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/**
 * One sentence fragment, or null when there is nothing to say: "a gate has worked here once, cast from the ocean", "a gate has worked here 2
 * times, cast from the ocean and a city room", "a gate works here from the ocean (4 of 5 casts worked)".
 */
export function gateHint(rules: AgentGateRules | undefined): string | null {
  if (rules === undefined || rules.successes < 1) return null;
  const sectors = Object.entries(rules.castSectors)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_SECTORS_NAMED)
    .map(([sector]) => placeOf(sector));
  const from = sectors.length === 0 ? '' : joined(sectors);
  if (rules.successes >= GATE_PLAIN_AT)
    return `a gate works here${from === '' ? '' : ` from ${from}`} (${rules.successes} of ${rules.attempts} casts worked)`;
  const times = rules.successes === 1 ? 'once' : `${rules.successes} times`;
  return `a gate has worked here ${times}${from === '' ? '' : `, cast from ${from}`}`;
}
