import { reasonFor } from '../service/permissions';
import { hasMap } from '../service/worldChoice';
import type { WhoAmI, WorldId, WorldInfo } from '../service/serviceClient';
import styles from '../../styles/WorldHome.module.scss';

/**
 * "Open a map": a card per world, with what it holds, where its first copy comes from, and what this account can do about it. A world
 * that has a map opens; an empty one is filled from its source by a builder or higher (or started empty). The server decides what the
 * account may do and answers it in `who.can`: this screen only shows the reason a button is off, in the server's terms.
 */

export interface WorldHomeProps {
  who: WhoAmI;
  worlds: WorldInfo[];
  signInUrl: string;
  /** The world being filled from its source right now (every button waits meanwhile), or `null`. */
  busy: WorldId | null;
  /** What went wrong the last time something was tried: under the world's card, or above the cards when it names none. */
  failure: { world: WorldId | null; message: string } | null;
  onOpen: (world: WorldId) => void;
  onLoad: (world: WorldId) => void;
  onStartEmpty: (world: WorldId) => void;
  onSignOut: () => void;
}

const SOURCE: Record<WorldInfo['sourceKind'], string> = {
  'published-folder': 'the DSL’s published map folder',
  'builder-areas': 'the MUD Builder’s area files',
};

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

function stateOf(world: WorldInfo): string {
  if (world.unreadable) return 'The stored map could not be read, so it is left untouched.';
  if (world.empty) return 'Nothing here yet: this world has no map.';
  const saved = world.savedAt ? ` · saved ${world.savedAt.slice(0, 10)}` : '';
  return `Revision ${world.revision} · ${plural(world.counts.areas, 'area')} · ${plural(world.counts.rooms, 'room')}${saved}`;
}

/** Why Load from source is off for this world, or `null`. A source the server lacks is said first: signing in would not change it. */
function loadReason(who: WhoAmI, world: WorldInfo): string | null {
  return world.configured ? reasonFor(who, 'load') : 'This server has no source set up for this world.';
}

export default function WorldHome({ who, worlds, signInUrl, busy, failure, onOpen, onLoad, onStartEmpty, onSignOut }: WorldHomeProps) {
  const waiting = busy !== null;
  return (
    <main className={styles.home} aria-labelledby="world-home-title">
      <h1 id="world-home-title">Open a map</h1>
      <p className={styles.lead}>Each world has its own shared map, kept on this server.</p>
      <p className={styles.account}>
        {who.signedIn ? (
          <>
            <span className={styles.who}>{who.username}</span>
            <span>({who.tier ?? 'user'})</span>
            <button type="button" onClick={onSignOut}>
              Sign out
            </button>
          </>
        ) : (
          <>
            <span>View only</span>
            {who.signInAvailable && (
              <a className={styles.signin} href={signInUrl}>
                Sign in
              </a>
            )}
          </>
        )}
      </p>

      {failure && failure.world === null && (
        <p role="alert" className={styles.failure}>
          {failure.message}
        </p>
      )}

      {worlds.length === 0 && <p className={styles.empty}>This server holds no world this editor knows.</p>}

      <ul className={styles.cards}>
        {worlds.map((world) => {
          const isBusy = busy === world.id;
          const reason = loadReason(who, world);
          const emptyReason = reasonFor(who, 'create');
          const why = reason ?? emptyReason;
          const reasonId = `world-${world.id}-reason`;
          return (
            <li key={world.id} className={styles.card} aria-label={world.name}>
              <h2>{world.name}</h2>
              <p className={styles.status}>{stateOf(world)}</p>
              <p className={styles.source}>
                First copy from {SOURCE[world.sourceKind]}
                {world.configured ? '' : ' (not set up on this server)'}
              </p>

              {hasMap(world) && (
                <div className={styles.actions}>
                  <button type="button" disabled={waiting} onClick={() => onOpen(world.id)}>
                    Open
                  </button>
                </div>
              )}

              {world.empty && !world.unreadable && (
                <>
                  <div className={styles.actions}>
                    <button type="button" disabled={waiting || reason !== null} aria-describedby={why ? reasonId : undefined} onClick={() => onLoad(world.id)}>
                      {isBusy ? 'Loading from source…' : 'Load from source'}
                    </button>
                    <button type="button" disabled={waiting || emptyReason !== null} aria-describedby={why ? reasonId : undefined} onClick={() => onStartEmpty(world.id)}>
                      Start with an empty map instead
                    </button>
                  </div>
                  {why && (
                    <p id={reasonId} className={styles.reason}>
                      {why}
                    </p>
                  )}
                </>
              )}

              {failure && failure.world === world.id && (
                <p role="alert" className={styles.failure}>
                  {failure.message}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
