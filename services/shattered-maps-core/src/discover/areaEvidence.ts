// services/shattered-maps-core/src/discover/areaEvidence.ts
//
// From a run of findings (classify.ts), is the walker leaving the mapped world, so that what follows is probably a new area? One edge finding can be a
// single room the map missed; a run of them, or one next to a quest that names an area the map does not have, is a new area. The answer is evidence with
// reasons and a confidence, never a fact: a Simulacrum run proves nothing about the DSL.

import { type MapIndex } from '../hierarchy.js';
import { normalizeTitle } from '../identity.js';
import { type Finding } from './classify.js';

export interface AreaEvidence {
  likelyNewArea: boolean;
  confidence: number;
  /** Consecutive edge or unknown findings at the end of the run (dark views are skipped). */
  run: number;
  /** The quest's area name is not an area of the map; null when no quest area was given. */
  questAreaUnmapped: boolean | null;
  reasons: string[];
}

/** An area of the map by name, case and spacing ignored. */
export function areaKnown(index: MapIndex, name: string): boolean {
  const want = normalizeTitle(name);
  for (const { area } of index.areas.values()) if (normalizeTitle(area.name) === want) return true;
  return false;
}

/** Findings that count as "off the map". */
function offMap(f: Finding): boolean {
  return f.kind === 'edge' || f.kind === 'unknown';
}

export interface AssessOptions {
  index?: MapIndex;
  /** The area the quest sends the player to ("Look in the general vicinity of <area>"). */
  questArea?: string;
  /** Edge or unknown findings in a row that make a new area likely on their own. Default 2. */
  minRun?: number;
}

export function assessNewArea(findings: readonly Finding[], options: AssessOptions = {}): AreaEvidence {
  const minRun = options.minRun ?? 2;
  let run = 0;
  for (let i = findings.length - 1; i >= 0; i -= 1) {
    const f = findings[i];
    if (f.kind === 'dark') continue;
    if (!offMap(f)) break;
    run += 1;
  }
  const questAreaUnmapped = options.questArea !== undefined && options.index ? !areaKnown(options.index, options.questArea) : null;
  const reasons: string[] = [];
  if (run > 0) reasons.push(`${run} view${run === 1 ? '' : 's'} in a row match no room of the map`);
  if (questAreaUnmapped === true) reasons.push(`the quest names "${options.questArea}", which is not an area of the map`);
  const likelyNewArea = run >= minRun || (run >= 1 && questAreaUnmapped === true);
  let confidence = 0;
  if (run > 0) confidence = 0.4 + 0.15 * Math.min(run - 1, 3);
  if (questAreaUnmapped === true && run > 0) confidence += 0.2;
  if (findings.some((f) => f.kind === 'edge' && f.confidence >= 0.85) && run > 0) confidence += 0.05;
  confidence = Math.min(0.95, Math.round(confidence * 100) / 100);
  return { likelyNewArea, confidence, run, questAreaUnmapped, reasons };
}
