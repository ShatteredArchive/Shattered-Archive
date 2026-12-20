// apps/game-client/src/components/gamePanels/PanelHost.tsx
//
// Draws the enabled panels of the character that is playing, or of the last one that was.
import React from 'react';
import styles from '../../styles/GamePanels.module.scss';
import { getCharacterState, subscribeCharacter } from '../../features/character/characterStore';
import {
  effectiveSettings,
  getPanels,
  panelPopoutKey,
  removePanel,
  subscribePanels,
  updatePanel,
  updatePanelSettings,
} from '../../features/gamePanels/panelStore';
import { isKnownPanelType, panelTitle } from '../../features/gamePanels/panelTypes';
import type { PanelBodyProps, PanelDefinition, PanelType } from '../../features/gamePanels/panelTypes';
import { usePopoutWindow } from '../../hooks/usePopoutWindow';
import AbilityPanel from './AbilityPanel';
import CriticalAffectsPanel from './CriticalAffectsPanel';
import DetachedPanel from './DetachedPanel';
import InventoryPanel from './InventoryPanel';
import NegativeAffectsPanel from './NegativeAffectsPanel';
import PanelFrame from './PanelFrame';

/** The component that draws each type's body. */
const BODIES: Record<PanelType, React.ComponentType<PanelBodyProps>> = {
  inventory: InventoryPanel,
  abilities: AbilityPanel,
  buffs: CriticalAffectsPanel,
  negative: NegativeAffectsPanel,
};

type HostedPanelProps = {
  panel: PanelDefinition;
  index: number;
  characterKey: string;
  characterName: string;
  inGame: boolean;
  onEdit: (panelId: string) => void;
};

/** One panel, in the page or in its own window. It goes with the panel: removing or disabling it closes the window. */
const HostedPanel: React.FC<HostedPanelProps> = ({ panel, index, characterKey, characterName, inGame, onEdit }) => {
  const title = panelTitle(panel);
  const popout = usePopoutWindow({ name: `sa-panel-${panel.id}`, title, geometryKey: panelPopoutKey(panel.id) });
  const Body = BODIES[panel.type];

  const content = (
    <Body
      characterKey={characterKey}
      settings={effectiveSettings(panel)}
      onSettings={(patch) => updatePanelSettings(characterKey, panel.id, patch)}
    />
  );
  const shared = {
    title,
    characterName,
    inGame,
    onDisable: () => updatePanel(characterKey, panel.id, { enabled: false }),
    onRemove: () => removePanel(characterKey, panel.id),
  };

  if (popout.win) {
    return (
      <DetachedPanel
        {...shared}
        target={popout.win}
        onReturn={popout.close}
        onEdit={() => {
          window.focus();
          onEdit(panel.id);
        }}
      >
        {content}
      </DetachedPanel>
    );
  }

  return (
    <PanelFrame
      {...shared}
      panelId={panel.id}
      index={index}
      onDetach={popout.open}
      onEdit={() => onEdit(panel.id)}
      notice={
        popout.blocked && (
          <div className={styles.blocked} role="alert">
            <span>Your browser blocked the new window. Allow pop-ups for this page, then try again.</span>
            <button type="button" className={styles.button} onClick={popout.open}>
              Try again
            </button>
          </div>
        )
      }
    >
      {content}
    </PanelFrame>
  );
};

export const PanelHost: React.FC<{ onEdit: (panelId: string) => void }> = ({ onEdit }) => {
  const character = React.useSyncExternalStore(subscribeCharacter, getCharacterState);
  const panels = React.useSyncExternalStore(subscribePanels, () => getPanels(character.key));
  const key = character.key;
  if (!key) return null;

  return (
    <>
      {panels
        .filter((panel) => panel.enabled && isKnownPanelType(panel.type))
        .map((panel, index) => (
          <HostedPanel
            key={panel.id}
            panel={panel}
            index={index}
            characterKey={key}
            characterName={character.name ?? ''}
            inGame={character.inGame}
            onEdit={onEdit}
          />
        ))}
    </>
  );
};

export default PanelHost;
