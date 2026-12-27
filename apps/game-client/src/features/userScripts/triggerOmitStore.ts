import { expandMatchTextWithGlobals } from './expand-global-vars';
import { getGlobalVar } from './globalScriptsStore';
import { safeTrim } from './safeTrim';

// apps/game-client/src/features/userScripts/triggerOmitStore.ts
export type OmitRule = {
  id: string;
  eventName: string;
  matchText?: string; // optional now
  caseInsensitive?: boolean;
  omitAll?: boolean;
};

type Compiled = {
  id: string;
  eventName: string;
  needle: string; // may be ''
  /** needle lowercased once at compile time — shouldOmitLine runs on every received line. */
  needleLower: string;
  regex?: RegExp;
  caseInsensitive: boolean;
  omitAll: boolean;
  /** The rule hides a line only because the plugin prints its own copy of it, so the line is not squelched. */
  replaces?: boolean;
};

let compiled: Compiled[] = [];

// ── Plugin omit rules (keyed by pluginId, bypasses global-var expansion) ──

const pluginCompiled: Map<string, Compiled[]> = new Map();

export type PluginOmitRuleInput =
  | { matchText: string; eventName?: string; caseInsensitive?: boolean; replaces?: boolean }
  | { pattern: string; flags?: string; eventName?: string; replaces?: boolean };

export function setPluginOmitRules(pluginId: string, rules: PluginOmitRuleInput[]): void {
  if (rules.length === 0) {
    pluginCompiled.delete(pluginId);
    return;
  }

  const next: Compiled[] = [];
  for (const r of rules) {
    const eventName = safeTrim(r.eventName ?? 'shatteredarchive:raw-data');
    if (!eventName) continue;

    if ('pattern' in r && r.pattern) {
      try {
        const regex = new RegExp(r.pattern, r.flags ?? 'i');
        next.push({
          id: `plugin::${pluginId}::regex::${r.pattern}`,
          eventName,
          needle: '',
          needleLower: '',
          regex,
          caseInsensitive: false,
          omitAll: false,
          replaces: r.replaces,
        });
      } catch {
        // skip invalid regex
      }
      continue;
    }

    const needle = safeTrim((r as { matchText: string }).matchText ?? '');
    if (!needle) continue;

    next.push({
      id: `plugin::${pluginId}::${needle}`,
      eventName,
      needle,
      needleLower: needle.toLowerCase(),
      caseInsensitive: (r as { caseInsensitive?: boolean }).caseInsensitive !== false,
      omitAll: false,
      replaces: r.replaces,
    });
  }

  if (next.length > 0) {
    pluginCompiled.set(pluginId, next);
  } else {
    pluginCompiled.delete(pluginId);
  }
}

export function setOmitRules(rules: OmitRule[], connectionId: string) {
  const next: Compiled[] = [];

  for (const r of rules) {
    const eventName = safeTrim(r.eventName);
    if (!eventName) continue;

    const omitAll = r.omitAll === true;

    // If omitAll, we keep the rule even with no needle.
    if (omitAll) {
      next.push({
        id: r.id,
        eventName,
        needle: '',
        needleLower: '',
        caseInsensitive: r.caseInsensitive === true,
        omitAll: true,
      });
      continue;
    }

    const raw = safeTrim(r.matchText ?? '');
    if (!raw) continue;

    const expanded = expandMatchTextWithGlobals(raw, (key) => getGlobalVar(connectionId, key)) ?? '';
    const needle = safeTrim(expanded);
    if (!needle) continue; // critical: prevents includes('') => true

    next.push({
      id: r.id,
      eventName,
      needle,
      needleLower: needle.toLowerCase(),
      caseInsensitive: r.caseInsensitive === true,
      omitAll: false,
    });
  }

  compiled = next;
}

// The lowercased form of the line being checked, computed at most once per line (not once per
// case-insensitive rule) and only when a case-insensitive text rule actually needs it. Kept at
// module level so no closure is allocated per received line.
let lowerForLine = '';
let lowerValue = '';

function lowerOf(line: string): string {
  if (lowerForLine !== line) {
    lowerValue = line.toLowerCase();
    lowerForLine = line;
  }
  return lowerValue;
}

function checkRules(rules: Compiled[], ev: string, line: string, squelchOnly: boolean): boolean {
  for (const r of rules) {
    if (r.eventName !== ev || (squelchOnly && r.replaces)) continue;
    if (r.omitAll) return true;
    if (r.regex) {
      r.regex.lastIndex = 0;
      if (r.regex.test(line)) return true;
      continue;
    }
    if (!r.needle) continue;
    if (r.caseInsensitive) {
      if (lowerOf(line).includes(r.needleLower)) return true;
    } else {
      if (line.includes(r.needle)) return true;
    }
  }
  return false;
}

/** `squelchOnly` leaves out the rules of plugins that print their own copy of the line they hide. */
/** Whether a plugin hides this line to print its own copy of it. */
export function isReplacedByPlugin(line: string): boolean {
  for (const rules of pluginCompiled.values()) {
    const own = rules.filter((rule) => rule.replaces);
    if (checkRules(own, 'shatteredarchive:raw-data', line, false) || checkRules(own, 'event:damage', line, false)) return true;
  }
  return false;
}

/** Whether one of the player's own triggers hides this line for this event (plugin rules left out). */
export function isOmittedByTrigger(eventName: string, line: string): boolean {
  return checkRules(compiled, eventName, line, false);
}

export function shouldOmitLine(eventName: string, line: string, squelchOnly = false): boolean {
  if (compiled.length === 0 && pluginCompiled.size === 0) return false;

  const ev = safeTrim(eventName);
  if (!ev) return false;

  if (checkRules(compiled, ev, line, squelchOnly)) return true;

  for (const rules of pluginCompiled.values()) {
    if (checkRules(rules, ev, line, squelchOnly)) return true;
  }

  return false;
}
