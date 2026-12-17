import React, { useMemo, useState } from 'react';
import { paletteToMobileRoles, type MobileRoles } from '../../features/hudLayout/themeMobileRoles';
import type { ThemePalette } from '../../features/hudLayout/themePalettes';
import styles from '../../styles/ThemePreview.module.scss';

export const PHONE_SCREENS = ['Play', 'Chat', 'Settings', 'Sheet'] as const;
export type PhoneScreen = (typeof PHONE_SCREENS)[number];

export interface PhonePreviewProps {
  palette: ThemePalette;
  label: string;
  /** The screen shown first. */
  initialScreen?: PhoneScreen;
}

type Colors = MobileRoles['colors'];

/** The phone app's bottom tabs, in its order. */
const PHONE_TABS = ['Home', 'Play', 'Chat', 'Library', 'Scripts', 'More'];

const Header: React.FC<{ c: Colors; title: string }> = ({ c, title }) => (
  <div className={styles.phoneHeader} style={{ background: c.header, color: c.text, borderBottom: `1px solid ${c.divider}` }}>
    {title}
  </div>
);

const TabBar: React.FC<{ c: Colors; active: string }> = ({ c, active }) => (
  <div className={styles.phoneTabs} style={{ background: c.tabBar, borderTopColor: c.divider }}>
    {PHONE_TABS.map((tab) => (
      <span key={tab} style={{ color: tab === active ? c.tabActive : c.tabInactive, fontWeight: tab === active ? 700 : 400 }}>
        {tab}
      </span>
    ))}
  </div>
);

const PlayScreen: React.FC<{ c: Colors }> = ({ c }) => (
  <>
    <Header c={c} title="Shattered Archive" />
    <div className={styles.phoneBody} style={{ background: c.page }}>
      <div className={styles.phoneCard} style={{ background: c.hudPanel, borderColor: c.hudBorder }}>
        <div style={{ color: c.hudAccent, fontWeight: 700 }}>Vitals</div>
        <div style={{ color: c.hudCritical }}>HP 82 / 120</div>
        <div style={{ color: c.hudAccent }}>Mana 40 / 90</div>
        <div style={{ color: c.hudWarning }}>Hungry</div>
      </div>
      <div style={{ flex: 1, padding: 6, fontFamily: 'monospace', background: c.terminalBackground, color: c.terminalText, borderRadius: 6 }}>
        <div>You are standing in a quiet square.</div>
        <div>A fountain trickles in the middle.</div>
        <div>&gt; look</div>
      </div>
      <div className={styles.phoneCard} style={{ background: c.input, borderColor: c.cardBorder, color: c.textDim }}>
        Type a command…
      </div>
    </div>
    <TabBar c={c} active="Play" />
  </>
);

const ChatScreen: React.FC<{ c: Colors; accentFill: string }> = ({ c, accentFill }) => (
  <>
    <Header c={c} title="Chat" />
    <div className={styles.phoneBody} style={{ background: c.page }}>
      <div className={styles.phoneRow}>
        <span className={styles.phoneChip} style={{ background: accentFill, color: c.accent }}>
          gossip
        </span>
        <span style={{ color: c.textMuted }}>09:41</span>
      </div>
      <div style={{ color: c.text }}>Mira: has anyone seen the fountain?</div>
      <div className={styles.phoneRow}>
        <span className={styles.phoneChip} style={{ background: c.chip, color: c.text }}>
          tell
        </span>
        <span style={{ color: c.textMuted }}>09:42</span>
      </div>
      <div style={{ color: c.warn }}>Orin tells you: careful, the rats bite.</div>
      <div style={{ color: c.danger }}>You are being attacked!</div>
      <div style={{ color: c.ok }}>You feel better.</div>
      <div style={{ flex: 1 }} />
      <div className={styles.phoneCard} style={{ background: c.input, borderColor: c.cardBorder, color: c.textDim }}>
        Say something…
      </div>
    </div>
    <TabBar c={c} active="Chat" />
  </>
);

const SettingsScreen: React.FC<{ c: Colors }> = ({ c }) => (
  <>
    <Header c={c} title="More" />
    <div className={styles.phoneBody} style={{ background: c.page }}>
      <div className={styles.phoneCard} style={{ background: c.card, borderColor: c.cardBorder }}>
        <div className={styles.phoneRow} style={{ color: c.text }}>
          <span>Theme</span>
          <span style={{ color: c.accent, fontWeight: 700 }}>✓</span>
        </div>
        <div style={{ height: 1, background: c.divider }} />
        <div className={styles.phoneRow} style={{ color: c.text }}>
          <span>Notifications</span>
          <span style={{ color: c.textMuted }}>On</span>
        </div>
        <div style={{ height: 1, background: c.divider }} />
        <div className={styles.phoneRow} style={{ color: c.textMuted }}>
          <span>Version</span>
          <span style={{ color: c.textDim }}>1.0</span>
        </div>
      </div>
      <div className={styles.phoneCard} style={{ background: c.card, borderColor: c.cardBorder, color: c.danger }}>
        Sign out
      </div>
    </div>
    <TabBar c={c} active="More" />
  </>
);

const SheetScreen: React.FC<{ c: Colors; scrim: string; selection: string }> = ({ c, scrim, selection }) => (
  <>
    <Header c={c} title="Shattered Archive" />
    <div className={styles.phoneBody} style={{ background: c.page }}>
      <div style={{ color: c.text }}>Choose a theme</div>
      <div className={styles.phoneScrim} style={{ background: scrim }} />
      <div className={styles.phoneSheet} style={{ background: c.card, color: c.text }}>
        <div style={{ fontWeight: 700 }}>Level 9</div>
        <div style={{ color: c.textMuted }}>Preview before you apply it.</div>
        <div className={styles.phoneRow} style={{ background: selection }}>
          <span>Selected row</span>
          <span style={{ color: c.accent }}>✓</span>
        </div>
        <div className={styles.phoneButton} style={{ background: c.accent, color: c.onAccent }}>
          Apply
        </div>
        <div className={styles.phoneButton} style={{ background: c.chip, color: c.text }}>
          Back
        </div>
      </div>
    </div>
    <TabBar c={c} active="More" />
  </>
);

/**
 * The phone app drawn from a palette, one screen at a time (Play, Chat, Settings, a sheet). Every colour comes from paletteToMobileRoles, the
 * table the phone's own preview sheet uses too, so this picture and the app cannot disagree. The status bar icons follow the scheme as the
 * phone's do (light icons on a dark theme, dark on a light one).
 */
export const PhonePreview: React.FC<PhonePreviewProps> = ({ palette, label, initialScreen = 'Play' }) => {
  const [screen, setScreen] = useState<PhoneScreen>(initialScreen);
  const roles = useMemo(() => paletteToMobileRoles(palette), [palette]);
  const c = roles.colors;
  const iconColour = roles.statusBar === 'light' ? '#ffffff' : '#000000';

  return (
    <div data-preview="phone" data-screen={screen}>
      <div className={styles.phone} role="img" aria-label={`Phone preview: ${label}, ${screen} screen`}>
        <div className={styles.phoneScreen} style={{ background: c.page }}>
          <div className={styles.phoneStatus} style={{ background: c.page, color: iconColour }} data-status-bar={roles.statusBar}>
            <span>9:41</span>
            <span>▂▄▆ ▮</span>
          </div>
          {screen === 'Play' && <PlayScreen c={c} />}
          {screen === 'Chat' && <ChatScreen c={c} accentFill={roles.translucent.accentFill} />}
          {screen === 'Settings' && <SettingsScreen c={c} />}
          {screen === 'Sheet' && <SheetScreen c={c} scrim={roles.translucent.scrim} selection={roles.translucent.selection} />}
        </div>
      </div>
      <div role="tablist" aria-label="Phone screen" className={styles.phoneSwitch}>
        {PHONE_SCREENS.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={screen === name} onClick={() => setScreen(name)} className={styles.phoneSwitchButton} data-selected={screen === name}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
};

export default PhonePreview;
