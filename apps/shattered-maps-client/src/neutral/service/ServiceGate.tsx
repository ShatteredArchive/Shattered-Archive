import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import NeutralApp from '../NeutralApp';
import WorldHome from '../components/WorldHome';
import { initialState, type NeutralState, type NoticeState } from '../store';
import { anonymous, createServiceClient, type ServiceClient, type WhoAmI, type WorldId, type WorldInfo } from './serviceClient';
import { pickWorld, readLastWorld, writeLastWorld } from './worldChoice';
import styles from '../../styles/ServiceGate.module.scss';
import '../../styles/neutral-base.scss';

/**
 * Decides which Mapper to show. It asks the origin it was loaded from whether a map server answers (`GET /api/whoami`):
 *   - no (any other answer, an error, no answer in time): the Mapper as it always was, browser-only (edge case E21);
 *   - yes: it asks which worlds the server holds (`GET /api/worlds`), opens the one used last (else the first that has a map) and runs
 *     the Mapper on that world's shared map with the account the server reports. When no world has a map, or an empty one is chosen,
 *     it shows the "Open a map" screen, where a builder fills a world from its source.
 * A hosting that has no `fetch` at all (a very old browser, a test) is "no" without asking.
 */

type Failure = { world: WorldId | null; message: string };

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

type Phase =
  | { kind: 'probing' }
  | { kind: 'standalone' }
  /** `want` is what "Try again" opens. */
  | { kind: 'failed'; who: WhoAmI; message: string; want: WorldId | 'auto' }
  | { kind: 'home'; who: WhoAmI; worlds: WorldInfo[]; busy: WorldId | null; failure: Failure | null }
  | { kind: 'ready'; who: WhoAmI; worlds: WorldInfo[]; world: WorldId; initial: NeutralState };

interface Options {
  /** Open the world even when it has no map (the editor of an empty world, to start one by hand). */
  openEmpty?: boolean;
  /** Said at the top of the editor once it opens. */
  notice?: NoticeState;
}

export default function ServiceGate({ client }: { client?: ServiceClient | null }) {
  const live = useMemo<ServiceClient | null>(() => (client !== undefined ? client : typeof fetch === 'function' ? createServiceClient() : null), [client]);
  const [phase, setPhase] = useState<Phase>(() => (live === null ? { kind: 'standalone' } : { kind: 'probing' }));
  /** Each run takes a number; one that is no longer the latest drops what it learned (a switch made while another was loading). */
  const latestRun = useRef(0);

  /** Opens `want`, probing the account first unless it is already known. The caller shows "Loading the map…" (the phase is already that at first). */
  const open = useCallback(
    async (want: WorldId | 'auto', known?: WhoAmI, options: Options = {}): Promise<void> => {
      if (live === null) return;
      const run = ++latestRun.current;
      const current = (): boolean => latestRun.current === run;
      const who = await (known ? Promise.resolve(known) : live.whoami()); // always a turn of the event loop before any state is set
      if (!current()) return;
      if (who === null) {
        setPhase({ kind: 'standalone' });
        return;
      }
      const listed = await live.worlds();
      if (!current()) return;
      if (!listed.ok) {
        setPhase({ kind: 'failed', who, message: listed.message, want });
        return;
      }
      const { worlds } = listed;
      const world = want === 'auto' ? pickWorld(worlds, readLastWorld()) : want;
      const info = world === null ? undefined : worlds.find((w) => w.id === world);
      if (world === null || !info || ((info.empty || info.unreadable) && !options.openEmpty)) {
        setPhase({ kind: 'home', who, worlds, busy: null, failure: null });
        return;
      }
      const loaded = await live.load(world);
      if (!current()) return;
      if (!loaded.ok) {
        setPhase({ kind: 'failed', who, message: loaded.message, want: world });
        return;
      }
      const { map, log, arranged, revision } = loaded.data;
      writeLastWorld(world);
      setPhase({ kind: 'ready', who, worlds, world, initial: { ...initialState(map, log, arranged), serviceRevision: revision, notice: options.notice ?? null } });
    },
    [live],
  );

  /** Shows the wait and then opens: what a click does. */
  const go = useCallback(
    (want: WorldId | 'auto', known: WhoAmI, options?: Options): void => {
      setPhase({ kind: 'probing' });
      void open(want, known, options);
    },
    [open],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first run sets no state before its first await (the phase starts as "probing"), so nothing renders twice
    void open('auto');
    return () => {
      latestRun.current += 1; // the page is going: whatever is still loading is dropped
    };
  }, [open]);

  if (phase.kind === 'standalone') return <NeutralApp />;
  if (phase.kind === 'probing') return <p role="status" className={styles.wait}>Loading the map…</p>;
  if (phase.kind === 'failed') {
    const { who, want } = phase;
    return (
      <div role="alert" className={styles.failed}>
        <p>{phase.message}</p>
        <button type="button" onClick={() => go(want, who)}>
          Try again
        </button>
      </div>
    );
  }
  const liveClient = live as ServiceClient;
  if (phase.kind === 'home') {
    const home = phase;

    /** Fills an empty world from its source, then opens it; the server's own words when it cannot. (The buttons are off while one load runs.) */
    const loadFromSource = async (world: WorldId): Promise<void> => {
      setPhase({ ...home, busy: world, failure: null });
      const out = await liveClient.loadFromSource(world);
      if (out.ok) {
        const names = out.result.withheld.length;
        const left = names === 0 ? '' : ` ${names === 1 ? 'One file was' : `${names} files were`} left out on purpose.`;
        go(world, home.who, { notice: { tone: 'ok', text: `Loaded from source as revision ${out.result.revision}: ${plural(out.result.counts.areas, 'area')}, ${plural(out.result.counts.rooms, 'room')}.${left}` } });
      } else if (out.code === 'not-empty') {
        // somebody else filled it first: their copy is the shared one, so open it rather than refuse
        go(world, home.who, { notice: { tone: 'ok', text: 'Somebody loaded this world just before you. This is their copy.' } });
      } else if (out.kind === 'unauthorized') {
        setPhase({ ...home, who: anonymous(home.who.signInAvailable), busy: null, failure: { world, message: 'Your sign-in ended. Sign in again to load this world.' } });
      } else {
        setPhase({ ...home, busy: null, failure: { world, message: out.message } });
      }
    };

    const signOut = async (): Promise<void> => {
      await liveClient.logout();
      setPhase({ ...home, who: anonymous(home.who.signInAvailable), failure: null });
    };

    return (
      <WorldHome
        who={home.who}
        worlds={home.worlds}
        signInUrl={liveClient.signInUrl}
        busy={home.busy}
        failure={home.failure}
        onOpen={(world) => go(world, home.who)}
        onLoad={(world) => void loadFromSource(world)}
        onStartEmpty={(world) => go(world, home.who, { openEmpty: true })}
        onSignOut={() => void signOut()}
      />
    );
  }
  const { who, worlds, world, initial } = phase;
  return (
    <NeutralApp
      key={world}
      initial={initial}
      service={{
        world,
        worlds,
        who,
        onWho: (next) => setPhase({ ...phase, who: next }),
        onSwitchWorld: (next) => go(next, who),
        onOpenHome: () => setPhase({ kind: 'home', who, worlds, busy: null, failure: null }),
        client: liveClient,
      }}
    />
  );
}
