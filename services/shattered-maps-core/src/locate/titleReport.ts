/**
 * A count, by room title, of how the published map copes with a stretch of play: for each title that matches a given word, how many arrivals were
 * off the map, sure, or on the map and not sure, which exit lists the title showed, and the runs of off-the-map arrivals ("stretches") that held
 * such a title, with the title of the room that ended each.
 *
 * It reads the views a log replay hands out (`ReplayOptions.onView`) and nothing else: no description, command, name or log line is kept. Room
 * titles and exit lists are game data. Pure: the caller gives the views in log order and prints the result.
 */

import { normalizeTitle } from '../identity.js';
import type { ReplayView } from './replay.js';

/** The most exit lists kept for one title; the rest are only counted. */
export const MAX_EXIT_LISTS = 20;
/** The most stretch enders kept; the rest are only counted. */
export const MAX_ENDERS = 50;
/** A stretch this long or longer is counted under this length. */
export const MAX_STRETCH_LENGTH = 20;

export interface TitleCounts {
  /** The title as it was first seen. */
  title: string;
  arrivals: number;
  /** No room of the map carries the title. */
  offMap: number;
  /** The locator was sure of the room. */
  sure: number;
  /** The title is on the map and the locator was not sure. */
  notSure: number;
  /** Exit lists seen (directions, sorted, comma separated) and how often. */
  exitLists: Record<string, number>;
  /** Arrivals with an exit list beyond `MAX_EXIT_LISTS` kinds. */
  otherLists: number;
}

export interface StretchEnder {
  /** The title of the first on-map arrival after the stretch, as first seen. */
  title: string;
  stretches: number;
  /** How many of those arrivals were sure. */
  sure: number;
}

export interface TitleReport {
  /** The words asked for, normalised. */
  needles: string[];
  /** Matching titles, most arrivals first. */
  titles: TitleCounts[];
  stretches: {
    /** Stretches that held a matching title. */
    kept: number;
    /** By length; the key `MAX_STRETCH_LENGTH` also holds the longer ones. */
    byLength: Record<number, number>;
    enders: StretchEnder[];
    /** Stretches ended by a title beyond `MAX_ENDERS` kinds. */
    otherEnders: number;
    /** Stretches closed by a new day or the end of the input, so with no ender. */
    unended: number;
  };
}

export interface TitleReporter {
  /** One view of the replay, in log order. */
  see(view: ReplayView): void;
  report(): TitleReport;
}

interface Open {
  length: number;
  holds: boolean;
}

export function createTitleReport(options: { titles: readonly string[] }): TitleReporter {
  const needles = options.titles.map(normalizeTitle).filter((n) => n !== '');
  const counts = new Map<string, TitleCounts>();
  const byLength = new Map<number, number>();
  const enders = new Map<string, StretchEnder>();
  let otherEnders = 0;
  let kept = 0;
  let unended = 0;
  let open: Open = { length: 0, holds: false };
  let day = '';

  function close(ender: { title: string; sure: boolean } | null): void {
    if (open.length > 0 && open.holds) {
      kept += 1;
      const length = Math.min(open.length, MAX_STRETCH_LENGTH);
      byLength.set(length, (byLength.get(length) ?? 0) + 1);
      if (ender === null) unended += 1;
      else {
        const key = normalizeTitle(ender.title);
        let entry = enders.get(key);
        if (!entry && enders.size < MAX_ENDERS) {
          entry = { title: ender.title, stretches: 0, sure: 0 };
          enders.set(key, entry);
        }
        if (entry) {
          entry.stretches += 1;
          if (ender.sure) entry.sure += 1;
        } else otherEnders += 1;
      }
    }
    open = { length: 0, holds: false };
  }

  function count(view: ReplayView, key: string, offMap: boolean): void {
    let entry = counts.get(key);
    if (!entry) {
      entry = { title: view.title, arrivals: 0, offMap: 0, sure: 0, notSure: 0, exitLists: {}, otherLists: 0 };
      counts.set(key, entry);
    }
    entry.arrivals += 1;
    if (offMap) entry.offMap += 1;
    else if (view.sureRoomId !== null) entry.sure += 1;
    else entry.notSure += 1;
    const list = view.exits.length === 0 ? '(none)' : [...view.exits].sort().join(',');
    if (list in entry.exitLists) entry.exitLists[list] += 1;
    else if (Object.keys(entry.exitLists).length < MAX_EXIT_LISTS) entry.exitLists[list] = 1;
    else entry.otherLists += 1;
  }

  function snapshot(): TitleReport['stretches'] {
    const lengths = new Map(byLength);
    let keptNow = kept;
    let unendedNow = unended;
    if (open.length > 0 && open.holds) {
      keptNow += 1;
      unendedNow += 1;
      const length = Math.min(open.length, MAX_STRETCH_LENGTH);
      lengths.set(length, (lengths.get(length) ?? 0) + 1);
    }
    return {
      kept: keptNow,
      byLength: Object.fromEntries([...lengths].sort((a, b) => a[0] - b[0])),
      enders: [...enders.values()]
        .map((e) => ({ ...e }))
        .sort((a, b) => b.stretches - a.stretches || a.title.localeCompare(b.title)),
      otherEnders,
      unended: unendedNow,
    };
  }

  return {
    see(view) {
      if (!view.arrival) return;
      if (view.day !== day) {
        close(null);
        day = view.day;
      }
      const key = normalizeTitle(view.title);
      const matches = needles.some((n) => key.includes(n));
      const offMap = view.titled.length === 0;
      if (matches) count(view, key, offMap);
      if (offMap) {
        open.length += 1;
        if (matches) open.holds = true;
      } else if (open.length > 0) close({ title: view.title, sure: view.sureRoomId !== null });
    },

    report() {
      return {
        needles,
        titles: [...counts.values()]
          .map((c) => ({ ...c, exitLists: { ...c.exitLists } }))
          .sort((a, b) => b.arrivals - a.arrivals || a.title.localeCompare(b.title)),
        stretches: snapshot(),
      };
    },
  };
}

const cell = (text: string): string => text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|');

/** The report as markdown tables: counts and game titles only. */
export function titleTable(report: TitleReport): string {
  if (report.titles.length === 0) return `no arrivals matched (${report.needles.join(', ')})`;
  const lines = [
    '| Title | Arrivals | Off the map | Sure | On the map, not sure | Exit lists seen |',
    '|---|---|---|---|---|---|',
  ];
  for (const t of report.titles) {
    const lists = Object.entries(t.exitLists)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([list, n]) => `${list}: ${n}`);
    if (t.otherLists > 0) lists.push(`other: ${t.otherLists}`);
    lines.push(`| ${cell(t.title)} | ${t.arrivals} | ${t.offMap} | ${t.sure} | ${t.notSure} | ${lists.join(' · ')} |`);
  }
  const s = report.stretches;
  lines.push('', `Stretches off the map that held a matching title: ${s.kept} (closed with no ender: ${s.unended})`);
  if (s.kept > 0) {
    lines.push('', '| Length | Stretches |', '|---|---|');
    for (const [length, n] of Object.entries(s.byLength))
      lines.push(`| ${Number(length) >= MAX_STRETCH_LENGTH ? `${length}+` : length} | ${n} |`);
    lines.push('', '| Ended by | Stretches | Sure |', '|---|---|---|');
    for (const e of s.enders) lines.push(`| ${cell(e.title)} | ${e.stretches} | ${e.sure} |`);
    if (s.otherEnders > 0) lines.push(`| other | ${s.otherEnders} | |`);
  }
  return lines.join('\n');
}
