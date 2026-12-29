// apps/game-client/src/features/questing/questWindowModel.ts
//
// What the Quest window says, as plain functions: which settings sit in which tab, the words for where the home came from, why a
// start did not happen, the countdown to the next quest. No React and no storage here, so each rule has a test of its own.

import type { HomeSource } from './questHome';
import type { QuestConfigKey } from './questConfig';
import { HOME_LABELS, HOME_PATHS, type HomeKey } from './questHomes';
import type { QuestRefusal } from './questController';

export type QuestTabId = 'run' | 'types' | 'routes' | 'shopping' | 'safety' | 'stats';

export const QUEST_TABS: ReadonlyArray<{ id: QuestTabId; label: string }> = [
  { id: 'run', label: 'Run' },
  { id: 'types', label: 'Quests' },
  { id: 'routes', label: 'Routes' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'safety', label: 'Safety' },
  { id: 'stats', label: 'Stats' },
];

/** The settings each tab edits. Every setting is in exactly one tab (a test holds this against the schema). */
export const TAB_SETTINGS: Readonly<Record<'types' | 'routes' | 'shopping' | 'safety', readonly QuestConfigKey[]>> = {
  types: ['questDifficulty', 'normalByMap', 'avoidAreas', 'waitOutBackoff', 'requestDelaySeconds'],
  routes: [
    'homeLocation',
    'useShortcuts',
    'returnByRecall',
    'returnToStart',
    'restAtQuestMaster',
    'afterQuestCommands',
    'walkWhenShorter',
    'afterPickupRules',
    'stepRooms',
    'routeOverrides',
  ],
  shopping: [
    'gemPouch',
    'gemGoldThreshold',
    'gemBluePrice',
    'gemMaxPerVisit',
    'eggQpThreshold',
    'eggContainer',
    'beeContainer',
  ],
  safety: ['autoRestart', 'startAlias', 'travelBuffs', 'refreshCommand', 'moveRefreshBelow', 'buffRetries', 'debug'],
};

/** "from your clan", "from your recall room, a guess": where the home in the header came from. */
export function homeSourceText(source: HomeSource): string {
  switch (source) {
    case 'choice':
      return 'your choice';
    case 'affiliation':
      return 'from your clan or kingdom';
    case 'recall-guess':
      return 'from your recall room, a guess';
    case 'user-default':
      return 'your default home';
  }
}

/** The header line: the home and where it came from, or what to do when none is known. */
export function homeLine(resolution: { home: HomeKey; source: HomeSource } | { home: null }): string {
  if (resolution.home === null) return 'No home known: choose one in the Routes tab';
  return `${HOME_LABELS[resolution.home]} (${homeSourceText(resolution.source)})`;
}

/** The header line for what is known of the character: level, class, race; says so when nothing is known yet. */
export function profileLine(
  profile: { level: number | null; className: string | null; raceName: string | null } | null,
): string {
  if (profile === null) return 'not seen yet';
  const parts = [profile.level === null ? null : `level ${profile.level}`, profile.raceName, profile.className].filter(
    (part): part is string => part !== null,
  );
  return parts.length > 0 ? parts.join(' ') : 'not seen yet';
}

/** The Shopping tab's line about the gem store of the home: whether the bot knows the way there. */
export function gemStoreLine(home: HomeKey | null): string {
  if (home === null) return 'Gem store: no home is known yet.';
  const known = HOME_PATHS[home].gem_merchant.length > 0;
  return known
    ? `Gem store for ${HOME_LABELS[home]}: the way is known, so the bot stops there after a hand-in to buy blue gems.`
    : `Gem store for ${HOME_LABELS[home]}: none set, so there is no stop. Set the "Task master to the gem store" route in the Routes tab to add one.`;
}

/** Why a start did not happen, in the words next to the Start button. */
export function refusalText(reason: Exclude<QuestRefusal, 'started'>): string {
  switch (reason) {
    case 'not-in-game':
      return 'Log a character in to start.';
    case 'already-running':
      return 'Already running.';
    case 'held':
      return 'Automation is stopped. Start it yourself again with Start once the stop is cleared.';
    case 'guide-off':
      return 'Elite quests need "Guide me for quests" on in the route window.';
    case 'no-home':
      return 'No home is known. Choose one in the Routes tab.';
  }
}

/** The time until the next quest may be asked for: "now" at zero or past it, "unknown" when the game has not said. */
export function countdownText(nextQuestAt: number | null, now: number): string {
  if (nextQuestAt === null) return 'unknown';
  const left = Math.ceil((nextQuestAt - now) / 1000);
  if (left <= 0) return 'now';
  const m = Math.floor(left / 60);
  const s = left % 60;
  return m > 0 ? `${m} min ${s} s` : `${s} s`;
}

/** The engine's state name as a sentence for the Run tab. */
export function stateText(state: string, running: boolean): string {
  if (!running) return 'Stopped';
  return state === 'idle' ? 'Running' : `Running: ${state.replace(/[-_]/g, ' ')}`;
}
