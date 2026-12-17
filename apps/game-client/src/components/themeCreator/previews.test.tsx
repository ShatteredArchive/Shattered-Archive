import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { customThemeVariables } from '../../features/hudLayout/customThemeSkin';
import { resetCustomThemeStoreForTests, upsertCustomTheme } from '../../features/hudLayout/customThemeStore';
import { makeCustomThemeId } from '../../features/hudLayout/customThemeTypes';
import { paletteToMobileRoles } from '../../features/hudLayout/themeMobileRoles';
import { getPalette, type ThemePalette } from '../../features/hudLayout/themePalettes';
import { PhonePreview, PHONE_SCREENS } from './PhonePreview';
import { PreviewPane } from './PreviewPane';
import { WebPreview } from './WebPreview';

const setActiveThemeAttribute = (id: string) => document.documentElement.setAttribute('data-hud-theme', id);
/** jsdom reports an inline hex colour as rgb(r, g, b). */
const rgb = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};
const clone = (id: string): ThemePalette => JSON.parse(JSON.stringify(getPalette(id)));

beforeEach(() => {
  window.localStorage.clear();
  resetCustomThemeStoreForTests();
  document.documentElement.removeAttribute('data-hud-theme');
});

describe('customThemeVariables', () => {
  it('lists the HUD names, the terminal background, the island colours and every ui token, in the generator order', () => {
    const names = customThemeVariables(getPalette('level-9')).map(([n]) => n);
    expect(names.slice(0, 7)).toEqual(['--sa-accent', '--sa-accent-glow', '--sa-panel-bg', '--sa-panel-border', '--sa-shell-bg', '--sa-warning', '--sa-critical']);
    expect(names.slice(7, 11)).toEqual(['--sa-terminal-bg', '--sa-island-bg', '--sa-island-border', '--sa-island-accent']);
    expect(names.filter((n) => n.startsWith('--sa-ui-'))).toHaveLength(20);
  });

  it('refuses a palette with a bad value, naming the key', () => {
    const bad = clone('level-9');
    bad.ui.bg = 'red; } x {';
    expect(() => customThemeVariables(bad)).toThrow(/ui\.bg/);
  });
});

describe('WebPreview', () => {
  it('carries the draft palette as inline custom properties on its own element only', () => {
    const palette = clone('level-9');
    palette.ui.bg = '#123456';
    palette.hud.panelBg = '#654321';
    render(<WebPreview palette={palette} label="Draft" />);
    const frame = screen.getByRole('img', { name: 'Game client preview: Draft' });
    expect(frame.style.getPropertyValue('--sa-ui-bg')).toBe('#123456');
    expect(frame.style.getPropertyValue('--sa-panel-bg')).toBe('#654321');
    expect(frame.style.getPropertyValue('--sa-terminal-bg')).toBe(palette.terminal.background);
    expect(frame.style.colorScheme).toBe('light');
    // the page is untouched: no attribute, no custom style element, no variable on the root
    expect(document.documentElement.getAttribute('data-hud-theme')).toBeNull();
    expect(document.getElementById('sa-custom-theme')).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--sa-ui-bg')).toBe('');
  });

  it('a changed token changes the wrapper and leaves the applied theme attribute as it was', () => {
    setActiveThemeAttribute('sky-high');
    const palette = clone('level-9');
    const { rerender } = render(<WebPreview palette={palette} label="Draft" />);
    const frame = () => screen.getByRole('img');
    expect(frame().style.getPropertyValue('--sa-ui-accent')).toBe(palette.ui.accent);
    rerender(<WebPreview palette={{ ...palette, ui: { ...palette.ui, accent: '#aa3366' } }} label="Draft" />);
    expect(frame().style.getPropertyValue('--sa-ui-accent')).toBe('#aa3366');
    expect(document.documentElement.getAttribute('data-hud-theme')).toBe('sky-high');
  });

  it('shows the pieces a theme is judged on: menu bar, terminal sample, HUD panels, a modal with its controls and the four states', () => {
    render(<WebPreview palette={getPalette('dungeon-keep')} label="Draft" />);
    const frame = screen.getByRole('img');
    for (const text of ['File', 'Theme Creator…', 'You are standing in a quiet square.', 'Vitals', 'Chat', 'Save', 'Cancel', 'Accent', 'Success', 'Warning', 'Danger', 'Selected row', 'Table row']) {
      expect(within(frame).getAllByText(new RegExp(text.replace(/[.…]/g, '.'))).length).toBeGreaterThan(0);
    }
  });

  it('does not draw an invalid palette (the error says which key)', () => {
    const bad = clone('level-9');
    bad.terminal.background = 'nope';
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(() => render(<WebPreview palette={bad} label="Bad" />)).toThrow(/terminal\.background/);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('PhonePreview', () => {
  it('draws the Play screen first, from the colour roles of the palette', () => {
    const palette = getPalette('powder-punch');
    const roles = paletteToMobileRoles(palette);
    const { container } = render(<PhonePreview palette={palette} label="Draft" />);
    expect(container.querySelector('[data-preview="phone"]')).toHaveAttribute('data-screen', 'Play');
    const terminal = screen.getByText('You are standing in a quiet square.').parentElement as HTMLElement;
    expect(terminal.style.background).toBe(rgb(roles.colors.terminalBackground));
    expect(terminal.style.color).toBe(rgb(roles.colors.terminalText));
    const vitals = screen.getByText('Vitals');
    expect(vitals.style.color).toBe(rgb(roles.colors.hudAccent));
    expect((vitals.parentElement as HTMLElement).style.background).toBe(rgb(roles.colors.hudPanel));
  });

  it('the screen switcher changes the screen: Play, Chat, Settings and the sheet each show their own content', () => {
    render(<PhonePreview palette={getPalette('level-9')} label="Draft" />);
    expect(PHONE_SCREENS).toEqual(['Play', 'Chat', 'Settings', 'Sheet']);
    const expectations: Array<[string, string]> = [
      ['Chat', 'Mira: has anyone seen the fountain?'],
      ['Settings', 'Notifications'],
      ['Sheet', 'Preview before you apply it.'],
      ['Play', 'Type a command…'],
    ];
    for (const [tab, text] of expectations) {
      fireEvent.click(screen.getByRole('tab', { name: tab }));
      expect(screen.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.getByRole('img')).toHaveAttribute('aria-label', expect.stringContaining(`${tab} screen`));
    }
  });

  it('can start on another screen', () => {
    render(<PhonePreview palette={getPalette('level-9')} label="Draft" initialScreen="Sheet" />);
    expect(screen.getByText('Preview before you apply it.')).toBeInTheDocument();
  });

  it('puts light status bar icons on a dark theme and dark icons on a light one', () => {
    const { container, rerender } = render(<PhonePreview palette={getPalette('dungeon-keep')} label="Draft" />);
    expect(container.querySelector('[data-status-bar]')).toHaveAttribute('data-status-bar', 'light');
    rerender(<PhonePreview palette={getPalette('level-9')} label="Draft" />);
    expect(container.querySelector('[data-status-bar]')).toHaveAttribute('data-status-bar', 'dark');
  });

  it('follows an edit: a changed accent reaches the active tab', () => {
    const palette = clone('level-9');
    const { rerender } = render(<PhonePreview palette={palette} label="Draft" />);
    const active = () => screen.getByText('Play', { selector: 'span' });
    expect(active().style.color).not.toBe('');
    const before = active().style.color;
    rerender(<PhonePreview palette={{ ...palette, ui: { ...palette.ui, accent: '#aa3366' } }} label="Draft" />);
    expect(active().style.color).not.toBe(before);
  });
});

describe('PreviewPane', () => {
  it('shows web and phone together to begin with, and the Web and Phone switches show one each', () => {
    render(<PreviewPane palette={getPalette('level-9')} label="Mine" />);
    expect(document.querySelector('[data-preview="web"]')).toBeInTheDocument();
    expect(document.querySelector('[data-preview="phone"]')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Web' }));
    expect(document.querySelector('[data-preview="web"]')).toBeInTheDocument();
    expect(document.querySelector('[data-preview="phone"]')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Phone' }));
    expect(document.querySelector('[data-preview="web"]')).not.toBeInTheDocument();
    expect(document.querySelector('[data-preview="phone"]')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Phone' })).toHaveAttribute('aria-checked', 'true');
  });

  it('says which scheme is in force beside the name', () => {
    const { rerender } = render(<PreviewPane palette={getPalette('level-9')} label="Mine" />);
    expect(screen.getByText('(light theme)')).toBeInTheDocument();
    rerender(<PreviewPane palette={getPalette('dungeon-keep')} label="Mine" />);
    expect(screen.getByText('(dark theme)')).toBeInTheDocument();
  });

  it('Compare with draws a second theme beside the draft, offers only themes that have a palette, and Nothing removes it', () => {
    const id = makeCustomThemeId();
    upsertCustomTheme({ id, name: 'Other', palette: clone('sky-high'), updatedAt: 1 });
    render(<PreviewPane palette={getPalette('level-9')} label="Mine" />);
    const select = screen.getByLabelText('Compare with') as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.textContent);
    expect(options).toContain('Sky High');
    expect(options).toContain('Other');
    expect(options).not.toContain('Default');
    expect(options).not.toContain('Slate & Amber');
    expect(document.querySelectorAll('[data-preview="web"]')).toHaveLength(1);

    fireEvent.change(select, { target: { value: 'sky-high' } });
    expect(document.querySelectorAll('[data-preview="web"]')).toHaveLength(2);
    expect(document.querySelectorAll('[data-preview="phone"]')).toHaveLength(2);
    expect(document.querySelector('[data-preview-of="Sky High"]')).toBeInTheDocument();

    fireEvent.change(select, { target: { value: id } });
    expect(document.querySelector('[data-preview-of="Other"]')).toBeInTheDocument();
    fireEvent.change(select, { target: { value: '' } });
    expect(document.querySelectorAll('[data-preview="web"]')).toHaveLength(1);
  });

  it('never applies a theme: the page attribute is the same before and after previewing and comparing', () => {
    setActiveThemeAttribute('default');
    render(<PreviewPane palette={getPalette('level-9')} label="Mine" />);
    fireEvent.change(screen.getByLabelText('Compare with'), { target: { value: 'sky-high' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Web' }));
    act(() => undefined);
    expect(document.documentElement.getAttribute('data-hud-theme')).toBe('default');
    expect(document.getElementById('sa-custom-theme')).toBeNull();
    expect(window.localStorage.getItem('shatteredArchive.hudTheme.id.v1')).toBeNull();
  });

  it('says a theme with no palette cannot be drawn and offers the way to get one', () => {
    render(<PreviewPane palette={null} label="Default" />);
    expect(screen.getByText(/Default has no palette to draw/)).toBeInTheDocument();
    expect(document.querySelector('[data-preview="web"]')).not.toBeInTheDocument();
  });
});
