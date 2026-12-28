// apps/game-client/src/features/plugins/core-plugins/groupRoster.ts
//
// Who is in the player's group right now, shared by the plugins that care (Auto Group feeds it from
// the `gr` replies and joins it already reads; Auto Rescue feeds it too and asks it "is this player in
// my group?"). In memory only: a group does not survive a disconnect, so it is never persisted and both
// plugins clear it when the connection closes.
//
// Each plugin owns one reader (createGroupReader) and feeds it every cleaned line. A reader keeps its
// own state for a `gr` reply in progress, so two plugins reading the same text cannot interleave, and
// publishes a whole list at once when the reply ends. Everything it publishes is idempotent.
//
// The game never prints a line when a member leaves a group you do not lead, so a remembered list goes
// stale. isGrouped therefore answers undefined once its information is older than the caller's max age,
// and the caller sends `gr` to refresh it. Facts that arrive one at a time (a group tell, a join line)
// only prove that one player is in; they never prove anyone is out.
//
// Line shapes confirmed against the Docker game-server logs (2026-12-18):
//   "Archal's group:"                              `gr` header; the name is the group's leader (us or not)
//   "[51 Arm] Tiberius   100% hp  83% mana  97% mv"   a `gr` row, leader included
//   "Ithelim joins your group."                    someone joined a group we lead
//   "Taeborlin joins Maccus's group."              someone joined a group we may be in (leader named)
//   "You remove Aeshma from your group."           we took someone out of a group we lead
//   "Archal tells the group 'rescue'"              only members can speak here

import { parseGroupRow, parseJoinedLine } from './auto-group-logic';
import { parseGroupTell } from './auto-rescue-logic';

const RE_HEADER = /^(.{1,60})'s group:$/;
const RE_JOINS_LEADER = /^([A-Z][A-Za-z']+) joins (.{1,60})'s group\.$/;
const RE_REMOVED = /^You remove ([A-Z][A-Za-z']+) from your group\.$/;
const UNKNOWN_LEADER = 'someone';

/** Lowercased name -> when we last had evidence that they are in the group. */
const members = new Map<string, number>();
/** When a whole `gr` list was last read; null when never (or cleared). */
let listedAt: number | null = null;
/** Lowercased leader named by the last `gr` header, or null. */
let leader: string | null = null;
const listeners = new Set<() => void>();

const notify = () => {
  for (const l of [...listeners]) l();
};

/** A whole list was read: it replaces everything known. */
function replaceRoster(newLeader: string, names: string[]) {
  const now = Date.now();
  members.clear();
  for (const n of names) members.set(n, now);
  listedAt = now;
  leader = newLeader.toLowerCase();
  notify();
}

/** One player is known to be in the group. Says nothing about anyone else. */
export function noteMember(name: string) {
  members.set(name.toLowerCase(), Date.now());
  notify();
}

/** One player is known to be out (we removed them). */
export function noteRemoved(name: string) {
  members.delete(name.toLowerCase());
  notify();
}

/** Forget everything: the connection dropped. */
export function clearRoster() {
  members.clear();
  listedAt = null;
  leader = null;
}

/**
 * true: seen in the group within maxAgeMs. false: a whole list read within maxAgeMs does not have them.
 * undefined: nothing recent enough to say, so ask the game with `gr`.
 */
export function isGrouped(name: string, maxAgeMs: number, now: number = Date.now()): boolean | undefined {
  const seen = members.get(name.toLowerCase());
  if (seen !== undefined && now - seen <= maxAgeMs) return true;
  if (listedAt !== null && now - listedAt <= maxAgeMs) return false;
  return undefined;
}

/** Called after the roster gains information. Returns the unsubscribe function. */
export function onRosterChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface GroupReader {
  /** Feed one clean line (ANSI removed, trimmed, non-empty), in the order the game sent them. */
  feed(line: string): void;
}

export function createGroupReader(): GroupReader {
  /** Open `gr` reply: the leader and the rows so far, or null when none is open. */
  let open: { leader: string; names: string[] } | null = null;

  const close = () => {
    if (!open) return;
    const done = open;
    open = null;
    replaceRoster(done.leader, done.names);
  };

  return {
    feed(line: string) {
      if (open) {
        const row = parseGroupRow(line);
        if (row !== null) {
          open.names.push(row);
          return;
        }
        // The first line that is not a row ends the reply (the prompt follows it).
        close();
      }

      const header = RE_HEADER.exec(line);
      if (header) {
        open = { leader: header[1], names: [] };
        return;
      }

      const tell = parseGroupTell(line);
      if (tell) {
        noteMember(tell.speaker);
        return;
      }

      const joined = parseJoinedLine(line);
      if (joined) {
        noteMember(joined);
        return;
      }

      const joinsLeader = RE_JOINS_LEADER.exec(line);
      if (joinsLeader) {
        // Only a join to OUR group's leader says anything about us: other parties print the same shape.
        const named = joinsLeader[2].toLowerCase();
        if (leader !== null && named === leader && named !== UNKNOWN_LEADER) noteMember(joinsLeader[1]);
        return;
      }

      const removed = RE_REMOVED.exec(line);
      if (removed) noteRemoved(removed[1]);
    },
  };
}
