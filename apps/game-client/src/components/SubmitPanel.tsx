// apps/game-client/src/components/SubmitPanel.tsx
//
// The map window's "Send for review": the player ticks their own rooms, portals and routes, reads exactly what would be sent, and sends it by pressing
// Send. Nothing leaves the browser before that press, and nothing at all while signed out. Below it, what was sent before and what became of it.

import React from 'react';
import { buildIndex, type MapFile, type MapSubmission, type NamedRoute } from '@shatteredarchive/shattered-maps-core';
import styles from '../styles/WorldMapWindow.module.scss';
import form from '../styles/MapRoomModal.module.scss';
import { getToken } from '../features/auth/authTokenStore';
import { loadMapSubmissions, sendMapSubmission, withdrawMapSubmission, type SentSubmission } from '../features/auth/cloudSync';
import type { LayerStore } from '../features/worldmap/mine/layerStore';
import type { PortalStore, OwnPortal } from '../features/worldmap/mine/portalStore';
import { buildSubmission, missingRooms, ownSubmittedRooms, type Picked } from '../features/worldmap/mine/submit';
import type { NamedRouteStore } from '../features/worldmap/route/namedRoutes';

export interface SubmissionCloud {
  signedIn: () => boolean;
  send: typeof sendMapSubmission;
  list: typeof loadMapSubmissions;
  withdraw: typeof withdrawMapSubmission;
}

export const SITE_SUBMISSIONS: SubmissionCloud = {
  signedIn: () => getToken() !== null,
  send: sendMapSubmission,
  list: loadMapSubmissions,
  withdraw: withdrawMapSubmission,
};

export interface SubmitPanelProps {
  layers: LayerStore;
  portals: PortalStore;
  routes: NamedRouteStore;
  world: { id: string; label: string };
  onClose: () => void;
  cloud?: SubmissionCloud;
}

const STATUS: Record<SentSubmission['status'], string> = {
  pending: 'Waiting',
  'in-review': 'In review',
  accepted: 'Accepted',
  rejected: 'Not accepted',
};

const SIGN_IN = 'Sign in to send for review.';

const flip = (set: ReadonlySet<string>, id: string): Set<string> => {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
};

const nothing = (): Picked => ({ rooms: new Set(), portals: new Set(), routes: new Set() });

const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

const SubmitPanel: React.FC<SubmitPanelProps> = ({ layers, portals, routes, world, onClose, cloud = SITE_SUBMISSIONS }) => {
  const [mine, setMine] = React.useState<{ layer: MapFile; portals: readonly OwnPortal[]; routes: readonly NamedRoute[] } | null>(null);
  const [picked, setPicked] = React.useState<Picked>(nothing);
  const [sent, setSent] = React.useState<readonly SentSubmission[] | null>(null);
  const [message, setMessage] = React.useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const signedIn = cloud.signedIn();

  const readMine = React.useCallback(async () => {
    const [layer, ownPortals, ownRoutes] = await Promise.all([layers.get(world.id), portals.list(world.id), routes.list(world.id)]);
    return { layer, portals: ownPortals, routes: ownRoutes };
  }, [layers, portals, routes, world.id]);

  const refreshSent = React.useCallback(async (): Promise<void> => {
    if (!cloud.signedIn()) return;
    const out = await cloud.list();
    if (out.kind === 'ok') setSent(out.data.submissions.filter((s) => s.submission.world === world.id));
    else setMessage({ text: out.kind === 'unauthenticated' ? SIGN_IN : `Your submissions could not be read: ${out.message}`, bad: true });
  }, [cloud, world.id]);

  React.useEffect(() => {
    let live = true;
    void readMine().then((found) => {
      if (live) setMine(found);
    });
    void refreshSent();
    return () => {
      live = false;
    };
  }, [readMine, refreshSent]);

  // the keyboard goes back to the game when the panel closes
  React.useEffect(() => () => document.getElementById('game-command-input')?.focus(), []);

  const rooms = React.useMemo(() => (mine ? ownSubmittedRooms(mine.layer) : []), [mine]);
  const count = picked.rooms.size + picked.portals.size + picked.routes.size;
  const built = mine && count > 0 ? buildSubmission(world.id, mine, picked) : null;
  const missing = mine ? missingRooms(mine, picked) : [];
  const roomName = (id: string): string => (mine ? buildIndex(mine.layer).rooms.get(id)?.room.title : undefined) ?? mine?.portals.find((p) => p.from === id)?.fromTitle ?? mine?.portals.find((p) => p.to === id)?.toTitle ?? id;

  const send = async (submission: MapSubmission): Promise<void> => {
    setBusy(true);
    setMessage(null);
    const out = await cloud.send(submission);
    setBusy(false);
    if (out.kind === 'ok') {
      setPicked(nothing());
      setMessage({ text: 'Sent. A reviewer will look at it before anything is published.', bad: false });
      await refreshSent();
    } else setMessage({ text: out.kind === 'unauthenticated' ? SIGN_IN : `It was not sent: ${out.message}`, bad: true });
  };

  const withdraw = async (id: string): Promise<void> => {
    const out = await cloud.withdraw(id);
    setMessage(out.kind === 'ok' ? { text: 'Withdrawn.', bad: false } : { text: out.kind === 'unauthenticated' ? SIGN_IN : out.message, bad: true });
    await refreshSent();
  };

  /** Takes one accepted item out of the player's own map (the published one now has it). One at a time: a reviewer may have taken only part. */
  const remove = async (what: () => Promise<unknown>): Promise<void> => {
    await what();
    setMine(await readMine());
    setPicked(nothing());
  };

  const tick = (kind: keyof Picked, id: string, label: React.ReactNode) => (
    <li key={id}>
      <label>
        <input type="checkbox" checked={picked[kind].has(id)} onChange={() => setPicked((was) => ({ ...was, [kind]: flip(was[kind], id) }))} /> {label}
      </label>
    </li>
  );

  const ownedItems = (entry: SentSubmission) => {
    if (!mine) return [];
    const items: { key: string; label: string; run: () => Promise<unknown> }[] = [];
    for (const room of entry.submission.rooms) if (rooms.some((r) => r.id === room.id)) items.push({ key: `r${room.id}`, label: `room ${room.title}`, run: () => layers.remove(world.id, room.id) });
    for (const p of entry.submission.portals) {
      const own = mine.portals.find((o) => o.from === p.from && o.command === p.command && o.to === p.to);
      if (own) items.push({ key: `p${own.id}`, label: `portal ${own.command}`, run: () => portals.remove(world.id, own.id) });
    }
    for (const route of entry.submission.routes) if (mine.routes.some((r) => r.id === route.id)) items.push({ key: `n${route.id}`, label: `route ${route.name}`, run: () => routes.remove(world.id, route.id) });
    return items;
  };

  return (
    <div className={`${styles.addPanel} ${form.form}`} role="group" aria-label="Send for review" data-ui>
      <h3>Send for review</h3>
      <p>Tick what you want others to have. A reviewer checks it before anything is published.</p>
      {!signedIn && <p className={form.error}>{SIGN_IN}</p>}

      {mine && rooms.length + mine.portals.length + mine.routes.length === 0 && <p>You have no rooms, portals or routes of your own yet.</p>}
      {mine && (
        <>
          {rooms.length > 0 && (
            <fieldset>
              <legend>My rooms</legend>
              <ul>{rooms.map((r) => tick('rooms', r.id, `${r.title} (${r.place.area})`))}</ul>
            </fieldset>
          )}
          {mine.portals.length > 0 && (
            <fieldset>
              <legend>My portals</legend>
              <ul>{mine.portals.map((p) => tick('portals', p.id, `${p.fromTitle}: ${p.command} → ${p.toTitle}`))}</ul>
            </fieldset>
          )}
          {mine.routes.length > 0 && (
            <fieldset>
              <legend>My routes</legend>
              <ul>{mine.routes.map((r) => tick('routes', r.id, `${r.name} (${r.rooms.length} rooms)${r.publishedId ? ', a correction' : ''}`))}</ul>
            </fieldset>
          )}
        </>
      )}

      {missing.length > 0 && <p className={form.error}>Also tick the room{missing.length === 1 ? '' : 's'} this uses: {missing.map(roomName).join(', ')}.</p>}
      {built && !built.ok && <p className={form.error}>This cannot be sent: {built.reason}.</p>}
      {built?.ok && (
        <section aria-label="What will be sent">
          <h4>What will be sent</h4>
          <ul>
            {built.submission.rooms.map((r) => (
              <li key={r.id}>
                Room “{r.title}”{r.sector ? `, ${r.sector}` : ''}, in {r.place.continent} / {r.place.area} / {r.place.subzone}. Exits:{' '}
                {Object.entries(r.exits).map(([dir, to]) => `${dir} to ${to ? roomName(to) : 'somewhere not known'}`).join(', ') || 'none'}.
                {r.description ? ` Description: ${r.description}` : ''}
              </li>
            ))}
            {built.submission.portals.map((p) => (
              <li key={`${p.from} ${p.command}`}>
                Portal “{p.command}” from {roomName(p.from)} to {roomName(p.to)}.
              </li>
            ))}
            {built.submission.routes.map((r) => (
              <li key={r.id}>
                Route “{r.name}”: {r.rooms.length} rooms from {roomName(r.rooms[0] as string)} to {roomName(r.rooms[r.rooms.length - 1] as string)}.
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={form.actions}>
        {signedIn && (
          <button type="button" disabled={busy || !built?.ok || missing.length > 0} onClick={() => built?.ok && void send(built.submission)}>
            Send
          </button>
        )}
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      {message && (
        <p className={message.bad ? form.error : undefined} role={message.bad ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}

      {sent && sent.length > 0 && (
        <>
          <h4>Sent before</h4>
          <ul aria-label="Sent before">
            {sent.map((s) => (
              <li key={s.id}>
                <span>
                  <strong>{STATUS[s.status]}</strong>, {s.createdAt.slice(0, 10)}: {plural(s.submission.rooms.length, 'room')}, {plural(s.submission.portals.length, 'portal')}, {plural(s.submission.routes.length, 'route')}
                  {s.reason ? `. Reviewer: ${s.reason}` : ''}
                </span>
                {s.status === 'pending' && (
                  <button type="button" onClick={() => void withdraw(s.id)}>
                    Withdraw
                  </button>
                )}
                {s.status === 'accepted' &&
                  ownedItems(s).map((item) => (
                    <button key={item.key} type="button" onClick={() => void remove(item.run)}>
                      Remove my copy of {item.label}
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

export default SubmitPanel;
