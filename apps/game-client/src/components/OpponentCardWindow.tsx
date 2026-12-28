/**
 * The opponent card (local-only): how much life a player has, as past fights in the logs show it. Loaded only in a build with
 * `__OPPONENT_CARD_LOCAL__` (pages/MainContainer). docs/game/opponent-card.md.
 */
import React from 'react';
import { createOpponentCardApi, NAME_RE, type OpponentCardApi } from '../features/opponentCard/api';
import { lifeRange } from '../features/opponentCard/format';
import { OPPONENT_CARD_BUNDLE_MARKER } from '../features/opponentCard/marker';
import type { OpponentCard, PlayerInfo, ScanStatus } from '../features/opponentCard/types';
import { useResizableModal } from '../hooks/useResizableModal';
import { useWindowLayer } from '../hooks/useWindowLayer';
import OpponentKit from './OpponentKit';
import OpponentNameField from './OpponentNameField';
import OpponentAssessment from './OpponentAssessment';
import { ResizeGrip } from './ResizeGrip';
import styles from '../styles/OpponentCardWindow.module.scss';

export const POLL_MS = 1000;
const UNREACHABLE = 'The opponent card service did not answer. Start it (docs/game/opponent-card.md) and try again.';

type Lookup =
  | { state: 'empty' }
  | { state: 'loading' }
  | { state: 'card'; card: OpponentCard }
  | { state: 'none'; name: string }
  | { state: 'error'; message: string };

const giveKeyboardBack = (): void => document.getElementById('game-command-input')?.focus();

const WholeFights: React.FC<{ card: OpponentCard }> = ({ card }) => (
  <>
    <p className={styles.range}>
      Life: <strong>{lifeRange(card.low!, card.high)}</strong>
    </p>
    <p className={styles.note}>No condition changes seen, so this is from whole fights and may include healing.</p>
    {card.fewFights && <p className={styles.warn}>Too few fights to judge any of them as out of range.</p>}
    {card.flagged.length > 0 && (
      <>
        <p className={styles.warn}>Left out as far above the others:</p>
        <ul className={styles.flagged}>
          {card.flagged.map((fight, index) => (
            <li key={index}>
              {lifeRange(fight.lo, fight.hi)} ({fight.reason === 'low' ? 'took far more damage than usual' : 'upper end far above usual'})
            </li>
          ))}
        </ul>
      </>
    )}
  </>
);

/** What the service also writes under the likely base on card.md; other HP gear adds up to 400 on top. */
const theoreticalLine = ({ hp, set }: { hp: number; set: number }): string =>
  `Theoretical max: ${hp} (+${set} set), ${hp + 400} with other hp gear`;

/** "Level 51 Sea Elf Illusionist, VR", with whatever of it is known. */
const who = ({ level, race, class: cls, org }: PlayerInfo): string =>
  [[level !== undefined && `Level ${level}`, race, cls].filter(Boolean).join(' '), org].filter(Boolean).join(', ');

/** The rest of what card.md lists about them, each only when known. */
const facts = ({ sex, craft, craftRank, status, team, lastSeen, lastLogin, source, onRoster }: PlayerInfo): string[] =>
  [
    sex && `Sex: ${sex}`,
    (craft || craftRank) && `Craft: ${[craft, craftRank].filter(Boolean).join(', ')}`,
    status && `Status: ${status}`,
    team && `Team: ${team}`,
    lastSeen !== undefined && `Last seen: ${new Date(lastSeen).toISOString().slice(0, 10)}`,
    lastLogin && `Last login: ${lastLogin.split(' ')[0]}`,
    source === 'roster' && 'Not in the People export',
    onRoster === false && 'Not on any roster',
  ].filter((fact): fact is string => Boolean(fact));

const Card: React.FC<{ card: OpponentCard }> = ({ card }) => (
  <section className={styles.card} aria-label="Card">
    <h3 className={styles.name}>{card.name}</h3>
    {card.player && <p className={styles.note}>{who(card.player)}</p>}
    {card.player && facts(card.player).length > 0 && <p className={styles.note}>{facts(card.player).join(' · ')}</p>}
    {card.assessment && <OpponentAssessment assessment={card.assessment} />}
    {!card.base && card.fights === 0 ? (
      <p className={styles.note}>No fight data on their HP.</p>
    ) : card.base ? (
      <>
        <p className={styles.range}>
          Likely base HP: <strong>{card.base.likely}</strong>
        </p>
        {card.base.decoys ? <p className={styles.note}>{card.base.decoys} tiny readings left out: likely images or decoys.</p> : null}
        {card.assessment?.theoretical && <p>{theoreticalLine(card.assessment.theoretical)}</p>}
        <p className={styles.range}>
          Likely band: <strong>{card.base.low === card.base.high ? card.base.low : `${card.base.low} to ${card.base.high}`}</strong>
        </p>
      </>
    ) : (
      <WholeFights card={card} />
    )}
    {card.base && card.low !== null && <p>Damage to defeat, healing included: {lifeRange(card.low, card.high)}</p>}
    {card.absorbed.typical !== null && <p>With healing: 9 in 10 fights under {card.absorbed.typical}</p>}
    {card.kit && <OpponentKit kit={card.kit} />}
    <p>Most ever absorbed: {card.absorbed.most}</p>
    <p className={styles.note}>
      {card.fights === 0 ? 'Never seen defeated' : `${card.fights} ${card.fights === 1 ? 'defeat' : 'defeats'}`}
      {card.base && `, ${card.base.readings} condition ${card.base.readings === 1 ? 'reading' : 'readings'}`}.
    </p>
    {/^\d{4}-/.test(card.updatedAt) && <p className={styles.note}>Card built {card.updatedAt.slice(0, 10)}</p>}
  </section>
);

/** Where an extra window starts, so it does not cover the one already open (slot 0, centered by the style sheet). */
const startPlace = (slot: number): { left: number; top: number } | null =>
  slot === 0 ? null : { left: 16 + ((slot - 1) % 6) * 48, top: 56 + ((slot - 1) % 6) * 32 };

const OpponentCardWindow: React.FC<{ isOpen: boolean; onClose: () => void; slot?: number; api?: OpponentCardApi }> = ({
  isOpen,
  onClose,
  slot = 0,
  api,
}) => {
  const client = React.useMemo(() => api ?? createOpponentCardApi(), [api]);
  const [name, setName] = React.useState('');
  const [lookup, setLookup] = React.useState<Lookup>({ state: 'empty' });
  const [scan, setScan] = React.useState<ScanStatus | null>(null);
  const [scanError, setScanError] = React.useState(false);
  const requests = React.useRef(new AbortController());
  const latestLookup = React.useRef(0);
  const field = React.useRef<HTMLInputElement | null>(null);

  const close = (): void => {
    onClose();
    giveKeyboardBack();
  };
  const layer = useWindowLayer({ open: isOpen, onEscape: close });
  // null until it is dragged: the style sheet centers it
  const [place, setPlace] = React.useState<{ left: number; top: number } | null>(() => startPlace(slot));
  const root = React.useRef<HTMLDivElement | null>(null);
  const { attach, style, gripProps } = useResizableModal({
    storageKey: 'shatteredarchive:modal-size:OpponentCardWindow:v1',
    centered: place === null,
    limits: { minWidth: 280, minHeight: 220 },
  });

  // closing (or leaving the page) cancels what is in flight and stops the progress poll
  React.useEffect(() => {
    if (!isOpen) return undefined;
    const controller = new AbortController();
    requests.current = controller;
    field.current?.focus();
    // a scan may still be running from before the window was closed
    client.scanStatus(controller.signal).then(
      (status) => !controller.signal.aborted && setScan(status),
      () => undefined, // said when the player asks for something
    );
    return () => controller.abort();
  }, [isOpen, client]);

  React.useEffect(() => {
    if (!isOpen || scan?.state !== 'running') return undefined;
    const { signal } = requests.current;
    const timer = setTimeout(() => {
      client.scanStatus(signal).then(
        (status) => !signal.aborted && setScan(status),
        () => {
          if (signal.aborted) return;
          setScan(null);
          setScanError(true);
        },
      );
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [isOpen, scan, client]);

  const startDrag = (event: React.PointerEvent<HTMLElement>): void => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    event.preventDefault(); // no text selection while dragging
    const rect = root.current!.getBoundingClientRect();
    const fromLeft = event.clientX - rect.left;
    const fromTop = event.clientY - rect.top;
    const move = (at: PointerEvent): void =>
      // the header stays on the screen, so the window can always be taken back
      setPlace({
        left: Math.max(0, Math.min(window.innerWidth - 120, at.clientX - fromLeft)),
        top: Math.max(0, Math.min(window.innerHeight - 44, at.clientY - fromTop)),
      });
    const stop = (): void => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', stop);
      document.removeEventListener('pointercancel', stop);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', stop);
    document.addEventListener('pointercancel', stop);
  };

  if (!isOpen) return null;

  const find = (wanted: string): void => {
    const ticket = ++latestLookup.current;
    if (!NAME_RE.test(wanted)) {
      setLookup({ state: 'error', message: 'Type one character name (letters and apostrophes).' });
      return;
    }
    const { signal } = requests.current;
    setLookup({ state: 'loading' });
    giveKeyboardBack();
    const show = (next: Lookup): void => {
      if (!signal.aborted && ticket === latestLookup.current) setLookup(next);
    };
    client.lookup(wanted, signal).then(
      (card) => show(card ? { state: 'card', card } : { state: 'none', name: wanted }),
      () => show({ state: 'error', message: UNREACHABLE }),
    );
  };

  const lookUp = (event: React.FormEvent): void => {
    event.preventDefault();
    find(name.trim());
  };

  const rescan = (): void => {
    const { signal } = requests.current;
    setScanError(false);
    client.startScan(signal).then(
      (status) => !signal.aborted && setScan(status),
      () => !signal.aborted && setScanError(true),
    );
  };

  const scanning = scan?.state === 'running';

  return (
    <div
      ref={(element) => {
        root.current = element;
        attach(element);
      }}
      className={styles.window}
      style={{ zIndex: layer.zIndex, ...(place && { ...place, transform: 'none' }), ...style }}
      onPointerDownCapture={layer.bringToFront}
      role="dialog"
      aria-label="Opponent card"
      data-marker={OPPONENT_CARD_BUNDLE_MARKER}
    >
      <header className={styles.header} onPointerDown={startDrag}>
        <h2 className={styles.title}>Opponent card</h2>
        <button type="button" className={styles.close} onClick={close} aria-label="Close">
          ✕
        </button>
      </header>
      <div className={styles.body}>
        <form className={styles.form} onSubmit={lookUp}>
          <OpponentNameField
            inputRef={field}
            value={name}
            onChange={setName}
            onPick={(picked) => {
              setName(picked);
              find(picked);
            }}
            suggest={client.names}
          />
          <button type="submit" className={styles.button} disabled={name.trim() === '' || lookup.state === 'loading'}>
            Look up
          </button>
        </form>

        <div aria-live="polite">
          {lookup.state === 'empty' && <p className={styles.note}>Type a name to see what past fights say about their life.</p>}
          {lookup.state === 'loading' && <p className={styles.note}>Looking up…</p>}
          {lookup.state === 'none' && <p className={styles.note}>No record of {lookup.name}.</p>}
          {lookup.state === 'error' && <p className={styles.error}>{lookup.message}</p>}
          {lookup.state === 'card' && <Card card={lookup.card} />}
        </div>

        <div className={styles.scan}>
          <button type="button" className={styles.button} onClick={rescan} disabled={scanning}>
            Rescan logs
          </button>
          <span className={styles.note} role="status">
            {scan?.state === 'running' && `Reading logs: ${scan.done} of ${scan.total}`}
            {scan?.state === 'done' && `Logs read: ${scan.total}. Look up again to see new fights.`}
            {scan?.state === 'failed' && 'The scan failed. See the service log.'}
          </span>
          {scanError && <p className={styles.error}>{UNREACHABLE}</p>}
        </div>
      </div>
      <ResizeGrip {...gripProps} />
    </div>
  );
};

export default OpponentCardWindow;
