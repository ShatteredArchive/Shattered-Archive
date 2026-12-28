// apps/game-client/src/components/quest/RouteCheck.tsx
//
// "Check on the map" for the Routes tab: follows one of the home's walks over the published map from the room the character's last recall
// left them in, and says where the map cannot follow it (checkPath). It reads the map only and sends nothing to the game.

import React, { useRef, useState } from 'react';
import { checkPath, describePathCheck, type PathCheck } from '../../features/questing/pathCheck';
import { applyHallOverrides } from '../../features/plugins/core-plugins/questbot-routes';
import { parseRouteOverrides } from '../../features/plugins/routeOverrides';
import { HOME_LABELS, HOME_PATHS, type HomeKey } from '../../features/questing/questHomes';
import type { RouteGraph } from '@shatteredarchive/shattered-maps-core';
import styles from '../../styles/QuestWindow.module.scss';

/** The walks that start in the recall room, as the player knows them. */
const WALKS: ReadonlyArray<{ id: string; label: string; steps: (paths: Record<string, string[]>) => string[] }> = [
  { id: 'quest_master', label: 'Recall room to the task master', steps: (p) => p.quest_master ?? [] },
  {
    id: 'gem_merchant',
    label: 'Recall room to the gem store (by the task master)',
    steps: (p) => [...(p.quest_master ?? []), ...(p.gem_merchant ?? [])],
  },
  { id: 'to_resting_room', label: 'Recall room to the resting room', steps: (p) => p.to_resting_room ?? [] },
  { id: 'vault', label: 'Recall room to the vault room', steps: (p) => p.vault ?? [] },
];

export interface RouteCheckProps {
  home: HomeKey | null;
  /** The saved `routeOverrides` JSON as it is now, so the check follows the walk the bot will send. */
  routeOverrides: () => string;
  /** The room the character's last recall left them in, or null. */
  recallRoomId: () => string | null;
  /** The graph over the published map, or null when it cannot be read. */
  openGraph: (signal: AbortSignal) => Promise<(RouteGraph & { titleOf?: (id: string) => string | undefined }) | null>;
}

type Outcome =
  | { kind: 'done'; label: string; check: PathCheck; titles: Array<string | undefined> }
  | { kind: 'note'; text: string };

export const RouteCheck: React.FC<RouteCheckProps> = ({ home, routeOverrides, recallRoomId, openGraph }) => {
  const [walk, setWalk] = useState(WALKS[0].id);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const run = useRef(0);

  if (home === null) return <div className={styles.note}>Choose a home first: a walk is checked for one home.</div>;

  const check = async () => {
    const mine = ++run.current;
    const chosen = WALKS.find((w) => w.id === walk) ?? WALKS[0];
    const start = recallRoomId();
    if (start === null) {
      setOutcome({
        kind: 'note',
        text: 'The recall room is not known yet. Type recall in the game once (with the map open, so it can place you), then check again.',
      });
      return;
    }
    const steps = chosen.steps(
      applyHallOverrides(home, HOME_PATHS[home], parseRouteOverrides(routeOverrides())) as Record<string, string[]>,
    );
    if (steps.length === 0) {
      setOutcome({ kind: 'note', text: `${HOME_LABELS[home]} has no steps for this walk.` });
      return;
    }
    setBusy(true);
    const controller = new AbortController();
    try {
      const graph = await openGraph(controller.signal);
      if (mine !== run.current) return;
      if (graph === null) {
        setOutcome({ kind: 'note', text: 'The map could not be read, so nothing was checked.' });
        return;
      }
      const result = await checkPath(graph, start, steps, controller.signal);
      if (mine !== run.current) return;
      const titles = result.steps.map((s) => (s.kind === 'moved' ? graph.titleOf?.(s.to) : undefined));
      setOutcome({ kind: 'done', label: chosen.label, check: result, titles });
    } catch {
      if (mine === run.current)
        setOutcome({ kind: 'note', text: 'The map could not be read, so nothing was checked.' });
    } finally {
      if (mine === run.current) setBusy(false);
    }
  };

  return (
    <div className={styles.field} data-setting="routeCheck">
      <div className={styles.labelRow}>
        <div className={styles.label}>Check a walk on the map</div>
      </div>
      <div className={styles.desc}>
        Follows the walk of {HOME_LABELS[home]} over the map from your recall room and shows the first step the map
        cannot follow. It reads the map only and sends nothing to the game.
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <select
          className={styles.input}
          aria-label="Walk to check"
          value={walk}
          onChange={(e) => setWalk(e.target.value)}
        >
          {WALKS.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label}
            </option>
          ))}
        </select>
        <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => void check()}>
          {busy ? 'Checking…' : 'Check on map'}
        </button>
      </div>
      {outcome?.kind === 'note' ? <div className={styles.note}>{outcome.text}</div> : null}
      {outcome?.kind === 'done' ? (
        <div style={{ marginTop: 6 }} aria-label="Check result">
          <div className={styles.desc}>
            <b>{outcome.label}:</b> {describePathCheck(outcome.check)}
          </div>
          <ol className={styles.facts}>
            {outcome.check.steps.map((s, i) => (
              <li key={`${i}-${s.step}`}>
                {s.step}
                {s.kind === 'moved'
                  ? ` → ${outcome.titles[i] ?? 'a room'}${s.sure ? '' : ' (link not confirmed)'}`
                  : s.kind === 'skipped'
                    ? ' (not a move)'
                    : ' ✗ the map cannot follow this step'}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
};

export default RouteCheck;
