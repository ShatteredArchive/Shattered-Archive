// apps/game-client/src/components/QuestWindow.tsx
//
// The Quest window (Main menu > Quest…): a floating window with no backdrop (the command input behind it keeps working; dragged by its
// header, resized from its corner, remembered), a status header with Start and Stop, the scope switch (my defaults or the character in the
// game), and tabs. Run shows the state; Quests, Routes, Shopping and Safety edit the layered settings; Stats shows the saved totals.
// The window owns no bot state: the engine runs from useQuesting (MainContainer), and closing the window stops nothing.

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useWindowLayer } from '../hooks/useWindowLayer';
import { useFloatingPanel } from '../hooks/useFloatingPanel';
import { RunTab } from './quest/RunTab';
import { StatsTab } from './quest/StatsTab';
import { QuestSettingsPanel } from './quest/QuestSettingsPanel';
import { RouteCheck } from './quest/RouteCheck';
import { getCharacterState, subscribeCharacter } from '../features/character/characterStore';
import { getCharacterProfile, subscribeCharacterProfile } from '../features/character/characterProfile';
import { characterKeyFor } from '../features/questing/questHost';
import type { QuestController } from '../features/questing/questController';
import type { QuestStatus } from '../features/questing/questStatus';
import { resolveConfig, type QuestLayer } from '../features/questing/questConfig';
import { questWalk } from '../features/questWalk';
import { sharedRouteWindow } from '../features/worldmap/route/routeWindow';
import { openRouteGraph, sharedRecallTracker, sharedWorldMapApi } from '../features/worldmap/useWorldMap';
import {
  gemStoreLine,
  homeLine,
  profileLine,
  QUEST_TABS,
  refusalText,
  TAB_SETTINGS,
  type QuestTabId,
} from '../features/questing/questWindowModel';
import styles from '../styles/QuestWindow.module.scss';

export interface QuestWindowProps {
  isOpen: boolean;
  onClose: () => void;
  connectionId: string;
  status: QuestStatus;
  controller: QuestController | null;
}

const SAFETY_FACTS: readonly string[] = [
  'The bot starts only with a character in the game, and not while the emergency stop is holding automation.',
  'The emergency stop ends the run at once and sends nothing more.',
  'A fight stops the walk. The bot carries on by itself after 30 seconds without one.',
  'Three bad quests in a row send the bot back to rest.',
];

export const QuestWindow: React.FC<QuestWindowProps> = ({ isOpen, onClose, connectionId, status, controller }) => {
  const [tab, setTab] = useState<QuestTabId>('run');
  const [scopeChoice, setScopeChoice] = useState<'user' | 'character'>('character');
  const [refusal, setRefusal] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // the map client the Elite avoid list reads its areas from, made once while the window is open
  const mapApi = useMemo(() => sharedWorldMapApi(), []);

  // the character in the game on THIS connection; the window re-reads it when anyone logs in or out
  const character = useSyncExternalStore(subscribeCharacter, getCharacterState, getCharacterState);
  const characterKey = characterKeyFor(connectionId);
  const characterName = characterKey && character.key === characterKey ? character.name : null;
  const profile = useSyncExternalStore(subscribeCharacterProfile, () =>
    getCharacterProfile(characterName ? characterKey : null),
  );
  const scope: 'user' | 'character' = characterKey ? scopeChoice : 'user';
  const layer: QuestLayer =
    scope === 'character' && characterKey ? { kind: 'character', characterKey } : { kind: 'user' };

  useEffect(() => {
    if (!isOpen) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a fresh reading when the window opens, then once a second for the countdown
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  const layerHandle = useWindowLayer({ open: isOpen, onEscape: () => onClose() });
  const panel = useFloatingPanel({
    storageKey: 'shatteredarchive:questwindow:v1',
    initial: { width: 640, height: 600 },
    limits: { minWidth: 360, minHeight: 280 },
  });

  if (!isOpen) return null;

  const noHome = status.home.home === null;
  const cannotStart = !controller
    ? 'Not ready yet.'
    : !characterKey
      ? 'Log a character in to start.'
      : noHome
        ? refusalText('no-home')
        : null;

  const start = () => {
    if (!controller) return;
    const result = controller.start();
    setRefusal(result.ok ? null : refusalText(result.reason));
  };
  const resume = () => {
    if (!controller) return;
    const result = controller.resume();
    setRefusal(result.ok ? null : refusalText(result.reason));
  };
  const stop = () => {
    controller?.stop();
    setRefusal(null);
  };

  const modal = (
    <div
      className={styles.modal}
      role="dialog"
      aria-label="Quest"
      data-ui
      onPointerDownCapture={layerHandle.bringToFront}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
      style={{
        position: 'fixed',
        left: panel.geometry.x,
        top: panel.geometry.y,
        width: panel.geometry.width,
        height: panel.geometry.height,
        zIndex: layerHandle.zIndex,
      }}
    >
      <div className={styles.header} onPointerDown={panel.onHeaderPointerDown}>
        <div className={styles.title}>Quest</div>
        <button className={styles.closeButton} type="button" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>

      <div className={styles.statusBar}>
        <span className={styles.statusFact}>
          Character: <b>{characterName ?? 'none in the game'}</b>
        </span>
        {characterName ? (
          <span className={styles.statusFact}>
            Seen: <b>{profileLine(profile)}</b>
          </span>
        ) : null}
        <span className={styles.statusFact}>
          Home: <b>{homeLine(status.home)}</b>
        </span>
        <span className={styles.statusFact}>
          State: <b>{status.running ? (status.active ? 'running' : 'waiting') : 'stopped'}</b>
        </span>
        <div className={styles.buttons}>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={start}
            disabled={status.running || cannotStart !== null}
          >
            Start
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={resume}
            disabled={status.running || cannotStart !== null}
            title="Carry on with the quest you have from where you stand now (after a fight or an attack), without going back to the task master first"
          >
            Resume
          </button>
          <button type="button" className={styles.secondaryButton} onClick={stop} disabled={!status.running}>
            Stop
          </button>
        </div>
        {!status.running && (cannotStart ?? refusal) ? (
          <div className={styles.reason}>{cannotStart ?? refusal}</div>
        ) : null}
      </div>

      {tab !== 'run' && tab !== 'stats' ? (
        <div className={styles.scopeBar}>
          <span>Editing:</span>
          <select
            aria-label="Editing scope"
            className={styles.input}
            style={{ width: 'auto' }}
            value={scope}
            onChange={(e) => setScopeChoice(e.target.value as 'user' | 'character')}
          >
            <option value="user">My defaults</option>
            {characterKey ? <option value="character">{characterName ?? 'This character'}</option> : null}
          </select>
          <span>{scope === 'user' ? 'for every character that does not set its own' : 'only this character'}</span>
        </div>
      ) : null}

      <div className={styles.tabs} role="tablist">
        {QUEST_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`${styles.tab} ${tab === t.id ? styles.tabActive : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className={styles.body} role="tabpanel">
        {tab === 'run' ? <RunTab status={status} now={now} /> : null}
        {tab === 'stats' ? <StatsTab /> : null}
        {tab === 'types' ? (
          <>
            <ul className={styles.facts}>
              <li>
                Elite quests walk by the map, so "Guide me for quests" must be on in the route window (now:{' '}
                <b>{questWalk()?.guideOn() ? 'on' : 'off'}</b>).{' '}
                <button type="button" className={styles.linkButton} onClick={() => sharedRouteWindow().open()}>
                  Open the route window
                </button>
              </li>
              <li>A quest the bot cannot place on the map is cleared and asked for anew.</li>
            </ul>
            <QuestSettingsPanel
              keys={TAB_SETTINGS.types}
              mapApi={mapApi}
              layer={layer}
              characterKey={characterKey}
              characterName={characterName}
            />
          </>
        ) : null}
        {tab === 'routes' ? (
          <>
            <RouteCheck
              home={status.home.home}
              routeOverrides={() => resolveConfig(characterKey).routeOverrides}
              recallRoomId={() => sharedRecallTracker().recallRoomId()}
              openGraph={openRouteGraph}
            />
            <ul className={styles.facts}>
              <li>
                Crossing continents: walk through your clan or kingdom portal, then gate. A gate works within one
                continent. A portal or nexus you have used before can cross continents too, but it burns a glittering
                stone: say where the stones are kept, and which spells may be used, in the route window&apos;s options.{' '}
                <button type="button" className={styles.linkButton} onClick={() => sharedRouteWindow().open()}>
                  Open the route window
                </button>
              </li>
            </ul>
            <QuestSettingsPanel
              keys={TAB_SETTINGS.routes}
              focusGroup={status.home.home}
              layer={layer}
              characterKey={characterKey}
              characterName={characterName}
            />
          </>
        ) : null}
        {tab === 'shopping' ? (
          <>
            <ul className={styles.facts}>
              <li>{gemStoreLine(status.home.home)}</li>
            </ul>
            <QuestSettingsPanel
              keys={TAB_SETTINGS.shopping}
              layer={layer}
              characterKey={characterKey}
              characterName={characterName}
            />
          </>
        ) : null}
        {tab === 'safety' ? (
          <>
            <ul className={styles.facts}>
              {SAFETY_FACTS.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
            <QuestSettingsPanel
              keys={TAB_SETTINGS.safety}
              layer={layer}
              characterKey={characterKey}
              characterName={characterName}
            />
          </>
        ) : null}
      </div>
      <div
        className={styles.resize}
        onPointerDown={panel.onResizePointerDown}
        aria-hidden="true"
        title="Drag to resize"
      />
    </div>
  );

  return createPortal(modal, document.body);
};

export default QuestWindow;
