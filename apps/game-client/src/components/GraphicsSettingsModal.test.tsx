import { render, screen, fireEvent, act, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { GraphicsSettingsModal } from './GraphicsSettingsModal';
import { HUD_THEME_IDS, getHudThemeId, setHudThemeId } from '../features/hudLayout/hudThemeStore';
import { THEME_REGISTRY } from '../features/hudLayout/themeRegistry';
import { builtInThemeGroup } from '../features/hudLayout/themeGroups';

const picker = () => screen.getByRole('radiogroup', { name: 'Theme' });
const row = (id: string) => picker().querySelector(`[data-theme-id="${id}"]`) as HTMLElement;
const checked = () => within(picker()).getByRole('radio', { checked: true });
const list = (group: 'light' | 'dark') => picker().querySelector(`section[data-group="${group}"]`) as HTMLElement;

function openLayout() {
  render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);
  fireEvent.click(screen.getByText('Layout'));
}

describe('GraphicsSettingsModal — Layout section', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('shows a Layout nav item, defaulting to the default theme', () => {
    openLayout();
    expect(checked()).toHaveTextContent('Default');
    expect(checked()).toBe(row('default'));
  });

  it('choosing a theme persists immediately (not gated behind Save)', () => {
    openLayout();

    fireEvent.click(row('slate-amber'));

    expect(getHudThemeId()).toBe('slate-amber');
    expect(checked()).toBe(row('slate-amber'));
  });

  it('reflects a previously-saved theme when reopened', () => {
    setHudThemeId('slate-amber');
    openLayout();

    expect(checked()).toBe(row('slate-amber'));
  });

  it('lists every registered theme once, labelled from the registry, in two lists: Light themes and Dark themes', () => {
    openLayout();

    const ids = Array.from(picker().querySelectorAll('[data-theme-id]')).map((el) => el.getAttribute('data-theme-id'));
    expect([...ids].sort()).toEqual([...HUD_THEME_IDS].sort());
    for (const id of HUD_THEME_IDS) {
      expect(row(id)).toHaveTextContent(THEME_REGISTRY[id].label);
      expect(list(builtInThemeGroup(id)).contains(row(id))).toBe(true);
    }
    expect(list('light')).toHaveAccessibleName('Light themes');
    expect(list('dark')).toHaveAccessibleName('Dark themes');
  });

  it('marks the list that holds the theme in use, and moves the mark when the theme changes lists', () => {
    openLayout();
    // Default is a dark theme
    expect(list('dark')).toHaveAttribute('data-active', 'true');
    expect(within(list('dark')).getByText('Current')).toBeInTheDocument();
    expect(list('light')).toHaveAttribute('data-active', 'false');
    expect(within(list('light')).queryByText('Current')).not.toBeInTheDocument();

    fireEvent.click(row('level-9')); // a light theme

    expect(list('light')).toHaveAttribute('data-active', 'true');
    expect(within(list('light')).getByText('Current')).toBeInTheDocument();
    expect(list('dark')).toHaveAttribute('data-active', 'false');
    expect(picker()).toHaveAttribute('data-active-group', 'light');
  });

  it('stays open on the Layout page, with its theme picker, after a live theme switch (TH-05)', () => {
    const onClose = jest.fn();
    render(<GraphicsSettingsModal isOpen onClose={onClose} />);
    fireEvent.click(screen.getByText('Layout'));

    fireEvent.click(row('slate-amber'));
    act(() => setHudThemeId('default')); // a switch made from somewhere else announces the change too

    expect(picker()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(getHudThemeId()).toBe('default');
  });

  it('choosing each listed theme saves it', () => {
    openLayout();

    for (const id of HUD_THEME_IDS) {
      fireEvent.click(row(id));
      expect(getHudThemeId()).toBe(id);
      expect(checked()).toBe(row(id));
    }
  });

  it('the (i) opens the themes help in place of the picker, keeps the choice, and Back returns to it', () => {
    openLayout();
    fireEvent.click(row('level-9'));

    fireEvent.click(screen.getByRole('button', { name: 'Help: themes' }));

    expect(screen.getByRole('article', { name: 'Themes help' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Help: themes' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('radiogroup', { name: 'Theme', hidden: true })).not.toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: /Back to layout settings/ }));

    expect(screen.queryByRole('article', { name: 'Themes help' })).not.toBeInTheDocument();
    expect(picker()).toBeVisible();
    expect(checked()).toBe(row('level-9'));
    expect(getHudThemeId()).toBe('level-9');
  });

  it('pressing the (i) again closes the themes help', () => {
    openLayout();
    const info = screen.getByRole('button', { name: 'Help: themes' });

    fireEvent.click(info);
    fireEvent.click(info);

    expect(screen.queryByRole('article', { name: 'Themes help' })).not.toBeInTheDocument();
    expect(info).toHaveAttribute('aria-pressed', 'false');
  });
});
