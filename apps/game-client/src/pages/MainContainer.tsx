// apps\game-client\src\pages\MainContainer.tsx
import React from 'react';
import { createPortal } from 'react-dom';
import styles from '../styles/MainContainer.module.scss';
import { useVisualViewportHeight } from '../hooks/useVisualViewportHeight';
import Terminal from '../components/Terminal';

import { UserStyleOverrideModal } from '../components/UserStyleOverrideModal';
import UserScriptSandboxModal from '../components/UserScriptSandboxModal';
import ConnectModal from '../components/ConnectModal';
import PluginsModal from '../components/PluginsModal';

import { useUserCssOverrides, useMainContainer } from '../hooks/useMainContainer';
import { usePlugins } from '../hooks/usePlugins';

import { MainMenuBar } from '../components/MainMenuBar';
import { getHudThemeId, HUD_THEME_CHANGED_EVENT, type ActiveThemeId } from '../features/hudLayout/hudThemeStore';
import { CUSTOM_THEMES_CHANGED_EVENT } from '../features/hudLayout/customThemeStore';
import { resolveActiveTheme } from '../features/hudLayout/themeRegistry';
import { useGameConnection } from '../hooks/useGameConnection';
import { useBeforeUnloadGuard } from '../hooks/useBeforeUnloadGuard';

import { CORE_PLUGINS } from '../features/plugins/registry';
import { pluginHost } from '../features/plugins/pluginHost';

import { applyCssToDom, getAppliedCss } from '../features/userStyles/userStyleOverrideStore';
import LibraryModal from '../components/LibraryModal';
import AccountModal from '../components/AccountModal';

import EquipmentModal from '../components/EquipmentModal';
import { useEquipmentCapture } from '../hooks/useEquipmentCapture';
import { useEquipmentDeltas } from '../hooks/useEquipmentDeltas';
import { startAffectsStore } from '../features/affects/affectsStore';
import { startInventoryCapture } from '../features/inventory/inventoryCapture';
import { startAbilityCapture } from '../features/abilities/abilityCapture';
import { adoptEquipmentRecord } from '../features/equipment/equipment-store';
import { connectionOfCharacter, getCharacterState, subscribeCharacter } from '../features/character/characterStore';

import AutoLevelingWizard from '../components/AutoLevelingWizard';
import QuestWindow from '../components/QuestWindow';
import { useRememberedOpen } from '../hooks/useRememberedOpen';
import { useAutoLeveling } from '../hooks/useAutoLeveling';
import { useQuesting } from '../hooks/useQuesting';
import { RuntimeSingleton } from '../features/userScripts/runtimeSingleton';
import { ShatteredArchiveTerminal } from '../features/terminal/shatteredArchiveTerminal';
import { DispatchEvent, ListenEvent } from '../features/event-emitter/event-dispatcher';
import { PLUGIN_CONFIG_PERSIST_EVENT, type PluginConfigPersistPayload } from '../features/plugins/pluginConfigPersist';
import FocusBarVitals from '../components/FocusBarVitals';
import ContributeIdentifyModal from '../components/ContributeIdentifyModal';
import ContributeCreatureLoreModal from '../components/ContributeCreatureLoreModal';
import ScriptingHelpModal from '../components/ScriptingHelpModal';
import { useAuthCallback } from '../hooks/useAuthCallback';
import { sharedCommandLog } from '../features/autoleveling/autoleveling-queue';
import { movementTracker } from '../features/movement/movementTracker';
import { startTrailRecorder } from '../features/worldmap/mine/trailRecorder';
import { startVisitRecorder } from '../features/worldmap/fog/visitRecorder';
import { subscribeLevelProgress } from '../features/charData/levelProgressStore';
import {
  sharedGateDetector,
  sharedQuestGiverLearner,
  sharedRecallTracker,
  sharedPositionService,
  sharedQuestGuide,
  bindQuestWalk,
  sharedTaleGuide,
} from '../features/worldmap/useWorldMap';
import { connectionIdForHost } from '../features/connection/connectionId';
import { LazyLoadBoundary } from '../components/LazyLoadBoundary';
import { sharedRouteWindow, useRouteWindowOpen } from '../features/worldmap/route/routeWindow';
import PanelHost from '../components/gamePanels/PanelHost';
import PanelManager from '../components/gamePanels/PanelManager';

// The world map window: a production feature, loaded only when it is first opened (it brings the map renderer with it).
const WorldMapWindow = React.lazy(() => import('../components/WorldMapWindow'));
// The route window: the way to the map's destination in a window of its own, independent of the map window (it stays when the map is closed).
const RouteWindow = React.lazy(() => import('../components/RouteWindow'));

// Local-only Copilot window. With `__COPILOT_LOCAL__` false (production) the import is removed and this is `null`.
const CopilotWindow = __COPILOT_LOCAL__ ? React.lazy(() => import('../components/CopilotWindow')) : null;

// Local-only opponent card: its own switch. With `__OPPONENT_CARD_LOCAL__` false (production) the import is removed and this is `null`.
const withAnotherWindow = (open: number[]): number[] => {
  let slot = 0;
  while (open.includes(slot)) slot++; // a closed window's place is used again
  return [...open, slot];
};
const OpponentCardWindow = __OPPONENT_CARD_LOCAL__ ? React.lazy(() => import('../components/OpponentCardWindow')) : null;

// Local-only Simulacrum Admin: its own switch, independent of Copilot's. With `__SIMULACRUM_ADMIN_LOCAL__` false (production) the import is
// removed and this is `null`.
const SimulacrumAdminHost = __SIMULACRUM_ADMIN_LOCAL__
  ? React.lazy(() => import('../components/SimulacrumAdminWindow'))
  : null;

// ── AI-METHOD ── regenerated by annotate_methods — do not hand-edit
// @ai-method: MainContainer — (no summary)
// @ai-hash: 66d5b39d
// ── END AI-METHOD ──
export const MainContainer: React.FC = () => {
  useVisualViewportHeight();
  useAuthCallback();
  const main = useMainContainer();
  const gameConn = useGameConnection();

  const [hudThemeId, setHudThemeIdState] = React.useState<ActiveThemeId>(() => getHudThemeId());
  const [viewportWidth, setViewportWidth] = React.useState(() =>
    typeof window === 'undefined' ? 1024 : window.innerWidth,
  );

  React.useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Live theme switching: setHudThemeId (hudThemeStore.ts) dispatches this on
  // every change, same-tab included (localStorage's native `storage` event
  // never fires for a change made in the tab that called setItem, so that
  // alone can't drive this).
  React.useEffect(() => {
    return ListenEvent<{ id: ActiveThemeId }>(HUD_THEME_CHANGED_EVENT, (payload) => {
      if (payload?.id) setHudThemeIdState(payload.id);
    });
  }, []);

  // A custom theme that is edited or deleted while it is the active one: re-read the stored id (a deleted theme reads as Default) and render again, so
  // the edited theme's styles are applied again (its revision changed) and a deleted one is replaced at once (E16).
  const [, setCustomRevision] = React.useState(0);
  React.useEffect(() => {
    return ListenEvent<object>(
      CUSTOM_THEMES_CHANGED_EVENT,
      () => {
        setHudThemeIdState(getHudThemeId());
        setCustomRevision((n) => n + 1);
      },
      { key: 'main-container:custom-themes' },
    );
  }, []);

  const { theme: activeTheme, ShellComponent: ActiveShell } = resolveActiveTheme(hudThemeId, viewportWidth);

  /**
   * Terminal hoisting: <Terminal/> is rendered ONCE below (outside the
   * per-theme Suspense tree) into a container that is NEVER swapped, instead
   * of each shell rendering its own <Terminal/>. A theme switch would
   * otherwise unmount/remount Terminal — useTerminal.ts creates a BRAND NEW
   * xterm.js instance on every mount (scrollback: 5000 lines, empty), so a
   * live switch would silently wipe the visible session history.
   *
   * createPortal's container is part of React's identity check for the
   * portal fiber: passing a DIFFERENT container on a later render — e.g. the
   * new shell's own terminal-slot div after a theme switch — makes React
   * unmount the old portal's subtree and mount a fresh one into the new
   * container, exactly the remount this hoist exists to avoid (confirmed
   * live via Playwright: the xterm scrollback was lost on switch when the
   * portal target itself was the swapped div). So `terminalHost` here is a
   * detached DOM node created ONCE (lazy useState initializer) and passed to
   * createPortal for the app's entire lifetime — the portal target never
   * changes, so Terminal never remounts. Getting it to the RIGHT visual spot
   * is a separate, plain DOM operation: the effect below re-parents this
   * same node with .appendChild() into whichever shell's slot is currently
   * attached. appendChild on a node that already has a parent MOVES it
   * (removes then reinserts), which preserves the live xterm canvas/state —
   * it does not recreate anything.
   */
  const [terminalHost] = React.useState<HTMLDivElement>(() => {
    const el = document.createElement('div');
    el.style.width = '100%';
    el.style.height = '100%';
    // Every shell's terminal slot (.terminalBody, .playAreaTerminalShell) is
    // `display: flex` on purpose — Terminal.tsx's own root divs size
    // themselves via `flex: 1; min-height: 0`, which only takes effect when
    // their DIRECT parent is a flex container. Without this, terminalHost is
    // a plain block box: Terminal's flex rules go inert, its height
    // collapses to content/default instead of filling the slot, and the
    // slot's own flex-allocated space is left showing as empty background
    // behind it (caught live: a real gap below the terminal in compact mode).
    el.style.display = 'flex';
    el.style.minHeight = '0';
    el.style.minWidth = '0';
    return el;
  });
  const [terminalSlot, setTerminalSlot] = React.useState<HTMLDivElement | null>(null);
  const terminalSlotRef = React.useCallback((el: HTMLDivElement | null) => {
    if (el) setTerminalSlot(el);
  }, []);

  React.useEffect(() => {
    if (terminalSlot && terminalHost.parentElement !== terminalSlot) {
      terminalSlot.appendChild(terminalHost);
    }
  }, [terminalSlot, terminalHost]);

  // A theme's styles apply only while IT is the one actually rendering (not
  // the theme that was selected but fell back away from at a narrow width —
  // resolveActiveTheme already accounts for that, activeTheme is always the
  // one whose styles belong on screen right now) — and get stripped back out
  // the moment that stops being true, so "switching themes off returns to
  // today's default shell exactly" (spec §6).
  React.useEffect(() => {
    activeTheme.loadStyles?.();
  }, [activeTheme.id, activeTheme.revision]);

  // Warn before closing/reloading the tab while a play-server connection is live.
  useBeforeUnloadGuard(gameConn.isConnected);

  const _userScriptRuntime = RuntimeSingleton.Instance.GetUserScriptRuntime;
  const _terminal = ShatteredArchiveTerminal.Instance;

  React.useEffect(() => {
    applyCssToDom(getAppliedCss());
  }, []);

  // App-lifetime singleton, independent of any one component's mount state (the compass
  // panel, autoleveling's own listeners, etc. all rely on this being bound regardless of
  // what else is currently mounted/unmounted).
  // counts effects from the start, whether or not anything on screen shows them yet
  React.useEffect(() => startAffectsStore(), []);
  React.useEffect(() => startInventoryCapture(), []);
  React.useEffect(() => startAbilityCapture(), []);
  React.useEffect(() => movementTracker.bind(), []);
  // a cast sent by anything (a timer, a macro) holds the game's queue: the tracker does not call a move behind it stalled
  React.useEffect(() => {
    const log = sharedCommandLog();
    movementTracker.setBusyAllowance(() => log.allowanceMs());
    return () => movementTracker.setBusyAllowance(null);
  }, []);
  // the rooms this browser sees, kept for the map window's add-room flow (titles and exits only; nothing leaves the browser)
  React.useEffect(() => startTrailRecorder(), []);
  // where the player is on the map, followed room by room whether or not the map is open (bound before the recorder that reads it)
  React.useEffect(() => sharedPositionService().bind(), []);
  // the quest master’s line can arrive with no map or route window open
  React.useEffect(() => sharedQuestGuide().bind(), []);
  React.useEffect(() => bindQuestWalk(), []);
  React.useEffect(() => sharedTaleGuide().bind(), []);
  // learns a gate, portal or nexus from a cast that worked; it also keeps the level the Gate rule needs
  React.useEffect(() => sharedGateDetector().bind(), []);
  // the room a recall leads to, which the quest master's walk starts from
  React.useEffect(() => sharedRecallTracker().bind(), []);
  React.useEffect(() => sharedQuestGiverLearner().bind(), []);
  React.useEffect(() => subscribeLevelProgress(() => undefined), []);
  // the rooms the player has certainly stood in, for the map's fog of war (recorded always; nothing leaves the browser)
  React.useEffect(() => startVisitRecorder(), []);

  const {
    userCssApplied,
    userCssDraft,
    setUserCssDraft,
    isStyleModalOpen,
    openStyleModal,
    closeStyleModal,
    saveUserCss,
    discardDraft,
  } = useUserCssOverrides();

  const [isScriptModalOpen, setIsScriptModalOpen] = React.useState(false);
  const [isPluginsModalOpen, setIsPluginsModalOpen] = React.useState(false);
  const [isAutoLevelingModalOpen, setIsAutoLevelingModalOpen] = React.useState(false);
  const [isQuestOpen, setIsQuestOpen] = useRememberedOpen('quest');

  // Contribute modals
  const [isIdentifyModalOpen, setIsIdentifyModalOpen] = React.useState(false);
  const [isLoreModalOpen, setIsLoreModalOpen] = React.useState(false);

  const handleOpenCustomStyles = () => openStyleModal();
  const handleOpenScriptSandbox = () => setIsScriptModalOpen(true);
  const handleOpenConnect = () => main.openConnectModal();
  const handleOpenAccount = () => main.openAccountModal();
  const handleOpenPlugins = () => setIsPluginsModalOpen(true);
  const handleOpenLibrary = () => main.openLibraryModal();
  const handleOpenEquipment = () => main.openEquipmentModal();
  const handleOpenAutoLeveling = () => setIsAutoLevelingModalOpen(true);
  const [isMapOpen, setIsMapOpen] = useRememberedOpen('map');
  const isRouteOpen = useRouteWindowOpen();
  // one entry for each open window, so two players can be compared side by side
  const [opponentCards, setOpponentCards] = React.useState<number[]>([]);
  const [isCopilotOpen, setIsCopilotOpen] = React.useState(false);
  const handleOpenCopilot = () => setIsCopilotOpen(true);
  // The menu says when Copilot is switched off (it starts off). The switch lives in the lazily loaded Copilot code, so it is read there;
  // with the build flag false this whole block is removed from the bundle.
  const [copilotOff, setCopilotOff] = React.useState(true);
  React.useEffect(() => {
    if (!__COPILOT_LOCAL__) return undefined;
    let cancelled = false;
    let stop: (() => void) | undefined;
    void import('../features/copilot').then(async (copilot) => {
      const runtime = await copilot.startCopilot();
      if (!runtime || cancelled) return;
      setCopilotOff(!runtime.enabled.get());
      stop = runtime.enabled.subscribe((on) => setCopilotOff(!on));
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  // Simulacrum Admin: the lazily loaded host says whether the client is on the simulacrum; the menu entry exists only while it is, and the
  // window closes the moment it is not (E2).
  const [isSimulacrumAdminOpen, setIsSimulacrumAdminOpen] = React.useState(false);
  const [simulacrumAdminAvailable, setSimulacrumAdminAvailable] = React.useState(false);
  const handleSimulacrumAdminAvailable = React.useCallback((available: boolean) => {
    setSimulacrumAdminAvailable(available);
    if (!available) setIsSimulacrumAdminOpen(false);
  }, []);
  const handleOpenSimulacrumAdmin = () => setIsSimulacrumAdminOpen(true);
  const handleOpenIdentifyObject = () => setIsIdentifyModalOpen(true);
  const handleOpenCreatureLore = () => setIsLoreModalOpen(true);

  // The panel manager; `focusId` is the panel whose Edit button opened it.
  const [panelManager, setPanelManager] = React.useState<{ focusId?: string } | null>(null);
  const handleEditPanel = React.useCallback((focusId: string) => setPanelManager({ focusId }), []);

  const [isScriptingHelpOpen, setIsScriptingHelpOpen] = React.useState(false);
  const handleOpenScriptingHelp = () => setIsScriptingHelpOpen(true);

  // The DSL game and the not-yet-connected state share `default`, so data saved
  // before the socket opens is the data the connected client reads. Custom
  // servers keep their own host:port id.
  const connectionId = React.useMemo(
    () => connectionIdForHost(gameConn.currentHost, gameConn.currentPort),
    [gameConn.currentHost, gameConn.currentPort],
  );

  React.useEffect(() => {
    if (!connectionId) {
      return;
    }
    DispatchEvent('shatteredarchive:connection-changed', {
      connectionId,
      host: gameConn.currentHost,
      port: gameConn.currentPort,
    });
  }, [connectionId, gameConn.currentHost, gameConn.currentPort]);

  const plugins = usePlugins(connectionId);

  // Equipment is kept per character. Without login data (GMCP off, a custom server) it stays on the server's record; the
  // modal keeps showing the last character of this server after they leave the game.
  const character = React.useSyncExternalStore(subscribeCharacter, getCharacterState);
  const currentKey = character.inGame ? character.key : null;
  const equipmentKey = currentKey ?? connectionId;
  const lastKeyHere = character.key?.startsWith(`${connectionId}::`) ? character.key : null;
  const equipmentViewKey = currentKey ?? lastKeyHere ?? connectionId;

  React.useEffect(() => {
    if (currentKey) void adoptEquipmentRecord(connectionOfCharacter(currentKey), currentKey);
  }, [currentKey]);

  useEquipmentCapture(equipmentKey);
  useEquipmentDeltas(equipmentKey);

  const auto = useAutoLeveling(connectionId, gameConn.isConnected);
  // the Quest engine: its own listeners, stopper and the typed pq commands; the Quest window reads its status and drives its controller
  const quest = useQuesting(connectionId);

  /**
   * Plugin lifetime is scoped to the CONNECTION, and to nothing else.
   *
   * This deliberately does not depend on `plugins.installed`. It used to, and the
   * cleanup below is a full `pluginHost.shutdown()` — so every change to the
   * installed list (a config edit, a cloud sync, the boot storage migration,
   * toggling any other plugin) destroyed and re-`create()`d EVERY plugin closure.
   * See pluginHost.syncInstalled for why that broke text-to-speech outright.
   */
  React.useEffect(() => {
    pluginHost.setConnection(connectionId);

    for (const p of CORE_PLUGINS) {
      pluginHost.registerModule(p.create());
    }

    return () => {
      pluginHost.shutdown();
    };
  }, [connectionId]);

  /**
   * Which of the registered plugins are running. Diffed, never rebuilt — a plugin
   * that is already enabled and still enabled keeps the exact instance (and so its
   * queues, timers and subscriptions) across every one of these passes.
   *
   * Depends on `connectionId` as well so it re-applies after the effect above has
   * rebuilt the host for a new connection; effects run in declaration order, so
   * registration has already happened by the time this runs.
   */
  React.useEffect(() => {
    pluginHost.syncInstalled(plugins.installed);
  }, [connectionId, plugins.installed]);

  // Theme→plugin auto-enable (e.g. slate-amber turning on
  // world-time-and-identity). Declared AFTER the registration effect above
  // on purpose — effects run in declaration order, and pluginHost.enable()
  // silently no-ops if the plugin isn't registered yet.
  React.useEffect(() => {
    activeTheme.onActivate?.();
  }, [connectionId, activeTheme.id]);

  /**
   * A plugin changing its OWN config (e.g. text-to-speech's floating mode bubble)
   * has to land in the same store the config modal writes, or the effect above
   * reverts it on the next installed-list change. The plugin only sends a patch;
   * the merge onto the saved record happens here, where that record lives.
   */
  React.useEffect(() => {
    return ListenEvent<PluginConfigPersistPayload>(PLUGIN_CONFIG_PERSIST_EVENT, ({ pluginId, patch }) => {
      if (!pluginId || !patch) return;
      const record = plugins.getInstallRecord(pluginId as never);
      if (!record) return;
      plugins.updatePluginConfig(pluginId as never, { ...(record.userConfig ?? {}), ...patch });
    });
  }, [plugins]);

  return (
    <div className={styles.root}>
      <MainMenuBar
        onOpenCustomStyles={handleOpenCustomStyles}
        onOpenScriptSandbox={handleOpenScriptSandbox}
        onOpenConnect={handleOpenConnect}
        onOpenAccount={handleOpenAccount}
        onOpenPlugins={handleOpenPlugins}
        onOpenLibrary={handleOpenLibrary}
        onOpenEquipment={handleOpenEquipment}
        onOpenPanels={() => setPanelManager({})}
        onOpenAutoLeveling={handleOpenAutoLeveling}
        onOpenQuest={() => setIsQuestOpen(true)}
        onOpenIdentifyObject={handleOpenIdentifyObject}
        onOpenCreatureLore={handleOpenCreatureLore}
        onOpenScriptingHelp={handleOpenScriptingHelp}
        onOpenMap={() => setIsMapOpen(true)}
        onOpenRoute={() => sharedRouteWindow().open()}
        onOpenCopilot={__COPILOT_LOCAL__ ? handleOpenCopilot : undefined}
        onOpenOpponentCard={__OPPONENT_CARD_LOCAL__ ? () => setOpponentCards(withAnotherWindow) : undefined}
        copilotOff={__COPILOT_LOCAL__ ? copilotOff : undefined}
        onOpenSimulacrumAdmin={
          __SIMULACRUM_ADMIN_LOCAL__ && simulacrumAdminAvailable ? handleOpenSimulacrumAdmin : undefined
        }
      />

      <FocusBarVitals />

      {/* Keyed by theme: choosing another theme after a failed load starts clean. */}
      <LazyLoadBoundary key={activeTheme.id} what="The screen layout">
        <React.Suspense fallback={null}>
          <ActiveShell
            isConnected={gameConn.isConnected}
            sendRaw={gameConn.sendRaw}
            onOpenAutoLeveling={handleOpenAutoLeveling}
            autoLevelMode={auto.config.mode}
            autoLevelRunState={auto.runState}
            onSightseeRescan={auto.rescanRoom}
            terminalSlotRef={terminalSlotRef}
            themeLabel={activeTheme.label}
          />
        </React.Suspense>
      </LazyLoadBoundary>

      {createPortal(<Terminal />, terminalHost)}

      <UserStyleOverrideModal
        isOpen={isStyleModalOpen}
        appliedCss={userCssApplied}
        draftCss={userCssDraft}
        onChangeDraft={setUserCssDraft}
        onPreview={(css) => {
          saveUserCss(css);
          closeStyleModal();
        }}
        onSave={(css) => {
          saveUserCss(css);
          closeStyleModal();
        }}
        onDiscardDraft={() => {
          discardDraft();
          closeStyleModal();
        }}
        onClose={closeStyleModal}
      />

      <UserScriptSandboxModal
        isOpen={isScriptModalOpen}
        onClose={() => setIsScriptModalOpen(false)}
        connectionId={connectionId}
      />

      <PluginsModal
        isOpen={isPluginsModalOpen}
        onClose={() => setIsPluginsModalOpen(false)}
        connectionId={connectionId}
      />

      <ConnectModal
        isOpen={main.isConnectModalOpen}
        onClose={main.closeConnectModal}
        isConnected={gameConn.isConnected}
        currentHost={gameConn.currentHost}
        currentPort={gameConn.currentPort}
        onConnect={gameConn.connect}
        onDisconnect={gameConn.disconnect}
      />

      <LibraryModal isOpen={main.isLibraryModalOpen} onClose={main.closeLibraryModal} connectionId={connectionId} />

      <AccountModal isOpen={main.isAccountModalOpen} onClose={main.closeAccountModal} connectionId={connectionId} />

      <EquipmentModal
        isOpen={main.isEquipmentModalOpen}
        onClose={main.closeEquipmentModal}
        connectionId={equipmentViewKey}
      />

      {(() => {
        const autoLevelingProps = {
          isOpen: isAutoLevelingModalOpen,
          onClose: () => setIsAutoLevelingModalOpen(false),
          connectionId,
          isConnected: gameConn.isConnected,
          config: auto.config,
          setConfig: auto.setConfig,
          runState: auto.runState,
          xpProgress: auto.xpProgress,
          socketReady: auto.socketReady,
          start: auto.start,
          stop: auto.stop,
          pause: auto.pause,
          resume: auto.resume,
          resetToDefaults: auto.resetToDefaults,
          moveNext: auto.moveNext,
          movePrev: auto.movePrev,
          rescanRoom: auto.rescanRoom,
        };
        return <AutoLevelingWizard {...autoLevelingProps} />;
      })()}

      <QuestWindow
        isOpen={isQuestOpen}
        onClose={() => setIsQuestOpen(false)}
        connectionId={connectionId}
        status={quest.status}
        controller={quest.controller}
      />

      {/* ✅ CHANGED: pass connectionId to both contribute modals */}
      <ContributeIdentifyModal
        isOpen={isIdentifyModalOpen}
        onClose={() => setIsIdentifyModalOpen(false)}
        connectionId={connectionId}
      />
      <ContributeCreatureLoreModal
        isOpen={isLoreModalOpen}
        onClose={() => setIsLoreModalOpen(false)}
        connectionId={connectionId}
      />

      <ScriptingHelpModal isOpen={isScriptingHelpOpen} onClose={() => setIsScriptingHelpOpen(false)} />

      {/* The world map: mounted only while open, so nothing is requested from the map API until the player asks for it. */}
      {isMapOpen && (
        <LazyLoadBoundary what="The map" onDismiss={() => setIsMapOpen(false)}>
          <React.Suspense fallback={null}>
            <WorldMapWindow isOpen={isMapOpen} onClose={() => setIsMapOpen(false)} />
          </React.Suspense>
        </LazyLoadBoundary>
      )}

      {/* The route window: mounted only while open; it does not need the map window. */}
      {isRouteOpen && (
        <LazyLoadBoundary what="The route window" onDismiss={() => sharedRouteWindow().close()}>
          <React.Suspense fallback={null}>
            <RouteWindow />
          </React.Suspense>
        </LazyLoadBoundary>
      )}

      {/* The player's panels and the window that manages them. */}
      <PanelHost onEdit={handleEditPanel} />
      {panelManager && <PanelManager focusId={panelManager.focusId} onClose={() => setPanelManager(null)} />}

      {/* Local-only Copilot: with the build flag false this branch and the lazy import are removed from the bundle. */}
      {__COPILOT_LOCAL__ && CopilotWindow && (
        <React.Suspense fallback={null}>
          <CopilotWindow isOpen={isCopilotOpen} onClose={() => setIsCopilotOpen(false)} />
        </React.Suspense>
      )}

      {/* Local-only opponent card: with its build flag false this branch and the lazy import are removed from the bundle. */}
      {__OPPONENT_CARD_LOCAL__ && OpponentCardWindow && (
        <React.Suspense fallback={null}>
          {opponentCards.map((slot) => (
            <OpponentCardWindow key={slot} slot={slot} isOpen onClose={() => setOpponentCards((open) => open.filter((other) => other !== slot))} />
          ))}
        </React.Suspense>
      )}

      {/* Local-only Simulacrum Admin: with its build flag false this branch and the lazy import are removed from the bundle. */}
      {__SIMULACRUM_ADMIN_LOCAL__ && SimulacrumAdminHost && (
        <React.Suspense fallback={null}>
          <SimulacrumAdminHost
            isOpen={isSimulacrumAdminOpen}
            onClose={() => setIsSimulacrumAdminOpen(false)}
            onAvailableChange={handleSimulacrumAdminAvailable}
          />
        </React.Suspense>
      )}
    </div>
  );
};

export default MainContainer;
