// A plugin that reprints a line in colour and an event:damage trigger that rewrites it would print it twice. The plugin's copy
// is the one kept: the trigger's writing is dropped for that line (userScriptRuntime) and the plugin appends this.

import { isOmittedByTrigger, shouldOmitLine } from '../../userScripts/triggerOmitStore';
import { parseDamageLine, parseDrainLine } from './damage-map';

const ansiRe = /\x1B\[[0-9;]*m/g;

/** " (N)" for a damage line a trigger would have rewritten with its number, else "". `line` keeps its colour codes. */
export function damageSuffix(line: string): string {
  const plain = line.replace(ansiRe, '');
  if (!isOmittedByTrigger('event:damage', plain) || shouldOmitLine('shatteredarchive:raw-data', plain, true)) return '';
  const amount = parseDamageLine(line)?.value ?? parseDrainLine(line)?.amount;
  return amount === undefined ? '' : ` (${amount})`;
}
