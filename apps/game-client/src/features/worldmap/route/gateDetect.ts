// apps/game-client/src/features/worldmap/route/gateDetect.ts
//
// Learns a shortcut from a cast that worked. Success is read from where the character arrives, never from the game's words: after `cast gate <words>` (or a
// portal or nexus and then `enter ...`), an arrival that is not an ordinary move, in an area listing exactly one creature those words name, is a record.
// Anything else records nothing. It listens to every send, typed or automatic, and sends nothing. Bound by the app for its whole life. Nothing is logged:
// the lines and records name creatures and places of the player's own play.

import { buildIndex, type ShortcutSpell } from '@shatteredarchive/shattered-maps-core';
import { subscribeSession } from '../../connection/sessionGate';
import { ListenEvent } from '../../event-emitter/event-dispatcher';
import { classifyMovement } from '../../movement/classifyMovement';
import type { AgentGatepost } from '../api';
import type { Scope } from '../fog/identity';
import type { PositionService } from '../position/positionService';
import type { Location } from '../session';
import type { AreaMetaState } from './areaMeta';
import { isOneLine, type GateStore } from './gateRecords';

/** How long after the cast a gate may take to move the character. */
export const CAST_WINDOW_MS = 30_000;
/** How long a portal or nexus may wait to be entered. */
export const PORTAL_WINDOW_MS = 120_000;
/** How long entering may take. */
export const ENTER_WINDOW_MS = 15_000;

type Located = Extract<Location, { status: 'located' }>;

// `c`, `ca`, `cas` or `cast`, the spell quoted or not, then what it is cast at
const CAST = /^\s*c(?:a(?:s(?:t)?)?)?\s+(?:'([^']*)'|"([^"]*)"|(\S+))\s+(\S.*?)\s*$/i;
const ENTER = /^\s*ent(?:e(?:r)?)?\s+(?:por|nex|gat)\w*\s*$/i;

export function parseCast(line: string): { spell: ShortcutSpell; words: string } | null {
  const found = isOneLine(line) ? CAST.exec(line) : null;
  if (found === null) return null;
  const said = (found[1] ?? found[2] ?? found[3]).trim().toLowerCase();
  // as the game takes a shortened spell name, from three letters
  const spell = (['gate', 'portal', 'nexus'] as const).find((name) => said.length >= 3 && name.startsWith(said));
  return spell === undefined ? null : { spell, words: found[4] };
}

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/['"]/g, ' ')
    .replace(/^\s*\d+\./, '')
    .split(/\s+/)
    .filter((word) => word !== '');

/** The one creature of the list that every typed word begins a word of; null for none, or for several. */
export function matchGatepost(posts: readonly AgentGatepost[], words: string): AgentGatepost | null {
  const typed = wordsOf(words);
  if (typed.length === 0) return null;
  const matches = posts.filter((post) => {
    const named = wordsOf(post.name);
    return typed.every((word) => named.some((name) => name.startsWith(word)));
  });
  return matches.length === 1 ? matches[0] : null;
}

/** Whether the map has an exit from the room the character was in to the one they are in: an ordinary move, not a transport. */
function isOneStep(from: Located, to: Located): boolean {
  const exits = buildIndex(from.area.map).linksFrom.get(from.roomIds[0]) ?? [];
  return exits.some((link) => link.to === to.roomIds[0]);
}

export interface GateDetectorDeps {
  store: Pick<GateStore, 'save'>;
  position: Pick<PositionService, 'onPlaced'>;
  /** Who is playing now. */
  scope: () => Scope;
  /** The site's area facts, with the gateposts. */
  facts: () => Promise<AreaMetaState>;
  now?: () => number;
}

export interface GateDetector {
  /** Starts listening; returns the release. */
  bind(): () => void;
  /** Resolves when the last arrival looked at has been dealt with. */
  whenSettled(): Promise<void>;
}

interface Pending {
  spell: ShortcutSpell;
  command: string;
  words: string;
  enter?: string;
  scope: Scope;
  from: Located;
  until: number;
}

export function createGateDetector(deps: GateDetectorDeps): GateDetector {
  const now = deps.now ?? Date.now;
  let pending: Pending | null = null;
  let here: Located | null = null;
  let running: Promise<void> = Promise.resolve();

  function onSend(line: string): void {
    const cast = parseCast(line);
    if (cast !== null) {
      // without knowing where it was cast from, an arrival cannot be told from a look
      pending =
        here === null
          ? null
          : {
              ...cast,
              command: line,
              scope: deps.scope(),
              from: here,
              until: now() + (cast.spell === 'gate' ? CAST_WINDOW_MS : PORTAL_WINDOW_MS),
            };
      return;
    }
    if (pending === null) return;
    if (pending.spell !== 'gate' && isOneLine(line) && ENTER.test(line)) {
      pending = { ...pending, enter: line, until: now() + ENTER_WINDOW_MS };
    } else if (classifyMovement(line).isMove) pending = null;
  }

  async function record(cast: Pending, to: Located): Promise<void> {
    const facts = await deps.facts();
    if (facts.status !== 'ready') return;
    const post = matchGatepost(facts.meta.gatepostsOf(to.area.id), cast.words);
    if (post === null) return;
    await deps.store.save(cast.scope, {
      spell: cast.spell,
      command: cast.command,
      ...(cast.enter === undefined ? {} : { enter: cast.enter }),
      gatepostName: post.name,
      ...(post.recommendedLevel === undefined ? {} : { recommendedLevel: post.recommendedLevel }),
      areaId: to.area.id,
      landingRoomIds: [...to.roomIds],
      at: now(),
    });
  }

  function onPlaced(location: Location): void {
    if (location.status !== 'located') return;
    here = location;
    const cast = pending;
    if (cast === null) return;
    if (now() > cast.until) {
      pending = null;
      return;
    }
    if (cast.spell !== 'gate' && cast.enter === undefined) return;
    // the same room again (a look): still waiting
    if (cast.from.roomIds.includes(location.roomIds[0])) return;
    pending = null;
    const scope = deps.scope();
    if (scope.character !== cast.scope.character || scope.world !== cast.scope.world) return;
    if (isOneStep(cast.from, location)) return;
    running = record(cast, location).catch(() => undefined);
  }

  return {
    bind() {
      const stops = [
        // the one point every line leaves by, typed or automatic, once each and after any alias has rewritten it
        ListenEvent<{ text?: string }>(
          'shatteredarchive:command-sent',
          (payload) => onSend(String(payload?.text ?? '')),
          {
            key: 'route-gate::sent',
          },
        ),
        deps.position.onPlaced((location) => onPlaced(location)),
        subscribeSession((change) => {
          if (change.state !== 'down') return;
          pending = null;
          here = null;
        }),
      ];
      return () => {
        stops.forEach((stop) => stop());
        pending = null;
      };
    },
    whenSettled: () => running,
  };
}
