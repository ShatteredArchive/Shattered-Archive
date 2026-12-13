// apps/copilot-server/src/hints/scope.ts
//
// What of a hint answer may be used in the world of the connection (Phase 82). The instant tier's evidence comes from the DSL logs, keyed by the room's name:
// on the Simulacrum it says something only about a room mirrored from the DSL, and there it is DSL evidence, not something tried on the Simulacrum. In any
// other Simulacrum room only what the room text suggests is left. A rule taught in the DSL is held to the same. A listed exit is open on the Simulacrum.

import { dropOpenExits } from '../suggest/commandText.js';
import type { World } from '../world/worlds.js';
import type { HintAnswer } from './types.js';

export function scopeHint(answer: HintAnswer, world: World | undefined, mirrored: boolean, exits: readonly string[]): HintAnswer {
  if (world !== 'sandbox') return answer;
  let scoped = answer;
  if (!mirrored) {
    if (answer.tier === 'instant') scoped = { ...answer, commands: answer.guesses ?? [], proven: [], notes: [] };
    else if (answer.tier === 'learned' && answer.taughtIn === 'dsl') scoped = { ...answer, commands: [], notes: [] };
  }
  return {
    ...scoped,
    commands: dropOpenExits(scoped.commands, exits),
    ...(scoped.proven === undefined ? {} : { proven: dropOpenExits(scoped.proven, exits) }),
  };
}
