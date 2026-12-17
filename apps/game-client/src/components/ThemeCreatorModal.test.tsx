import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ThemeCreatorModal } from './ThemeCreatorModal';
import * as store from '../features/hudLayout/customThemeStore';
import { getCustomTheme, listCustomThemes, resetCustomThemeStoreForTests, upsertCustomTheme } from '../features/hudLayout/customThemeStore';
import { CUSTOM_THEME_MAX_COUNT, makeCustomThemeId } from '../features/hudLayout/customThemeTypes';
import { getHudThemeId, setHudThemeId } from '../features/hudLayout/hudThemeStore';
import { getPalette } from '../features/hudLayout/themePalettes';

const dialog = () => screen.getByRole('dialog', { name: 'Theme Creator' });
const picker = () => within(dialog()).getByRole('radiogroup', { name: 'Themes' });
const row = (id: string) => picker().querySelector(`[data-theme-id="${id}"]`) as HTMLElement;
const field = (label: string) => screen.getByLabelText(`${label} value`) as HTMLInputElement;

function open(onClose = jest.fn()) {
  const view = render(<ThemeCreatorModal isOpen onClose={onClose} />);
  return { onClose, ...view };
}

function makeTheme(name = 'Mine') {
  const id = makeCustomThemeId();
  upsertCustomTheme({ id, name, palette: { ...JSON.parse(JSON.stringify(getPalette('sky-high'))), label: name }, updatedAt: 1 });
  return id;
}

beforeEach(() => {
  window.localStorage.clear();
  resetCustomThemeStoreForTests();
});

describe('ThemeCreatorModal opening', () => {
  it('renders nothing while closed and a dialog named Theme Creator when open', () => {
    const { rerender } = render(<ThemeCreatorModal isOpen={false} onClose={jest.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rerender(<ThemeCreatorModal isOpen onClose={jest.fn()} />);
    expect(dialog()).toBeInTheDocument();
  });

  it('says in one line what the window is for: previews, Apply, keeping the themes, and that the phone can use them', () => {
    render(<ThemeCreatorModal isOpen onClose={jest.fn()} />);
    expect(within(dialog()).getByText(/Make your own theme: pick colours, check them in the two previews, then Apply\. Export or Account Save keeps them; the phone app can use them too\./)).toBeInTheDocument();
  });

  it('starts on the theme in use, shows it checked in the Light or Dark list that holds it, and explains that a built-in cannot be changed', () => {
    setHudThemeId('level-9');
    open();
    expect(within(picker()).getByRole('radio', { checked: true })).toBe(row('level-9'));
    const light = picker().querySelector('section[data-group="light"]') as HTMLElement;
    expect(light).toHaveAttribute('data-active', 'true');
    expect(within(light).getByText('Selected')).toBeInTheDocument();
    expect(within(row('level-9')).getByText('Applied')).toBeInTheDocument();
    expect(screen.getByText(/built-in theme and cannot be changed/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
  });

  it('keeps its own fixed colours, so a colour typed into it can never make the editor unreadable', () => {
    const id = makeTheme('Mine');
    setHudThemeId(id);
    open();
    fireEvent.change(field('Page'), { target: { value: '#000001' } });
    fireEvent.change(field('Text'), { target: { value: '#000002' } });
    expect(dialog().style.getPropertyValue('--sa-ui-bg')).toBe('#101010');
    expect(dialog().style.getPropertyValue('--sa-ui-text')).toBe('#cccccc');
    expect(getCustomTheme(id)?.palette.ui.bg).toBe('#000001'); // the edit itself still reaches the stored theme (and so the page)
  });

  it('Escape closes it', () => {
    const { onClose } = open();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the close button closes it', () => {
    const { onClose } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('ThemeCreatorModal making themes', () => {
  it('New from selected copies the selected built-in, names it, stores it, selects it and applies it at once', () => {
    setHudThemeId('level-9');
    open();
    fireEvent.click(screen.getByRole('button', { name: 'New from selected' }));

    const made = listCustomThemes();
    expect(made).toHaveLength(1);
    expect(made[0].name).toBe('Level 9 copy');
    expect(made[0].palette.ui.bg).toBe(getPalette('level-9').ui.bg);
    expect(made[0].palette.label).toBe('Level 9 copy');
    expect(getHudThemeId()).toBe(made[0].id);
    expect(within(picker()).getByRole('radio', { checked: true })).toBe(row(made[0].id));
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Level 9 copy');
    expect(field('Page').value).toBe(getPalette('level-9').ui.bg);
  });

  it('starts a copy of Default from Dungeon Keep and says so, since Default has no palette of its own', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'New from selected' }));
    const made = listCustomThemes()[0];
    expect(made.name).toBe('Default copy');
    expect(made.palette.ui.bg).toBe(getPalette('dungeon-keep').ui.bg);
    expect(screen.getByRole('alert')).toHaveTextContent('Default has no editable colours, so the copy starts from Dungeon Keep.');
  });

  it('a copy of a custom theme copies its colours', () => {
    const id = makeTheme('Mine');
    setHudThemeId(id);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'New from selected' }));
    const copy = listCustomThemes().find((t) => t.name === 'Mine copy');
    expect(copy?.palette.ui.bg).toBe(getPalette('sky-high').ui.bg);
    expect(copy?.id).not.toBe(id);
  });

  it('refuses a 31st theme, says why, and changes nothing', () => {
    for (let i = 0; i < CUSTOM_THEME_MAX_COUNT; i += 1) makeTheme(`T${i}`);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'New from selected' }));
    expect(screen.getByRole('alert')).toHaveTextContent('up to 30 custom themes');
    expect(listCustomThemes()).toHaveLength(CUSTOM_THEME_MAX_COUNT);
  });
});

describe('ThemeCreatorModal preview', () => {
  const webFrame = () => within(dialog()).getByRole('img', { name: /^Game client preview/ });

  it('draws the selected built-in theme in web and phone, and says a theme with no palette cannot be drawn', () => {
    setHudThemeId('level-9');
    open();
    expect(webFrame().style.getPropertyValue('--sa-ui-bg')).toBe(getPalette('level-9').ui.bg);
    expect(dialog().querySelector('[data-preview="phone"]')).toBeInTheDocument();
    fireEvent.click(row('default'));
    expect(within(dialog()).getByText(/Default has no palette to draw/)).toBeInTheDocument();
    expect(dialog().querySelector('[data-preview="web"]')).not.toBeInTheDocument();
  });

  it('follows each edit of a custom theme without applying it, and the page keeps the theme it had', () => {
    const id = makeTheme('Mine');
    setHudThemeId('dungeon-keep');
    open();
    fireEvent.click(row(id));
    expect(getHudThemeId()).toBe('dungeon-keep');
    fireEvent.change(field('Accent'), { target: { value: '#445566' } });
    expect(webFrame().style.getPropertyValue('--sa-ui-accent')).toBe('#445566');
    expect(getHudThemeId()).toBe('dungeon-keep');
    expect(document.documentElement.style.getPropertyValue('--sa-ui-accent')).toBe('');
    fireEvent.click(within(dialog()).getByRole('button', { name: /Undo/ }));
    expect(webFrame().style.getPropertyValue('--sa-ui-accent')).toBe(getPalette('sky-high').ui.accent);
  });
});

describe('ThemeCreatorModal sharing', () => {
  it('offers export of the selected theme only while a custom theme is selected, and an import shows up in the list', () => {
    const id = makeTheme('Mine');
    setHudThemeId('dungeon-keep');
    open();
    const exportScope = () => within(dialog()).getByLabelText('Export') as HTMLSelectElement;
    expect(within(exportScope()).getByRole('option', { name: 'Selected theme' })).toBeDisabled();
    fireEvent.click(row(id));
    expect(within(exportScope()).getByRole('option', { name: 'Selected theme' })).toBeEnabled();

    const imported = { id: makeCustomThemeId(), name: 'Imported one', updatedAt: 3, palette: { ...JSON.parse(JSON.stringify(getPalette('level-9'))), label: 'Imported one' } };
    fireEvent.change(within(dialog()).getByLabelText('Theme text to import'), {
      target: { value: JSON.stringify({ format: 'shattered-archive-themes', version: 1, themes: [imported] }) },
    });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Read pasted text' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Import' }));
    expect(row(imported.id)).toBeInTheDocument();
    expect(getCustomTheme(imported.id)?.name).toBe('Imported one');
  });
});

describe('ThemeCreatorModal editing', () => {
  function openWithTheme() {
    const id = makeTheme('Mine');
    setHudThemeId(id);
    return { id, ...open() };
  }

  it('an edit is stored at once, and the page theme follows because it is the applied one', () => {
    const { id } = openWithTheme();
    fireEvent.change(field('Accent'), { target: { value: '#445566' } });
    expect(getCustomTheme(id)?.palette.ui.accent).toBe('#445566');
    expect(getCustomTheme(id)?.palette.ui.bg).toBe(getPalette('sky-high').ui.bg);
  });

  it('Undo and Redo walk back and forward through the edits and keep the stored copy in step', () => {
    const { id } = openWithTheme();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    fireEvent.change(field('Accent'), { target: { value: '#445566' } });
    fireEvent.change(field('Accent'), { target: { value: '#778899' } });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(getCustomTheme(id)?.palette.ui.accent).toBe('#445566');
    expect(field('Accent').value).toBe('#445566');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(getCustomTheme(id)?.palette.ui.accent).toBe(getPalette('sky-high').ui.accent);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(getCustomTheme(id)?.palette.ui.accent).toBe('#445566');
  });

  it('Reset theme returns to the colours the editing began with, and can itself be undone', () => {
    const { id } = openWithTheme();
    fireEvent.change(field('Accent'), { target: { value: '#445566' } });
    fireEvent.change(field('Page'), { target: { value: '#010203' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset theme' }));
    expect(getCustomTheme(id)?.palette).toEqual({ ...getPalette('sky-high'), label: 'Mine' });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(getCustomTheme(id)?.palette.ui.bg).toBe('#010203');
  });

  it('shows a contrast warning count that changes with the colours, and still saves a theme that has warnings', () => {
    const { id } = openWithTheme();
    expect(screen.getByRole('status')).toHaveTextContent('No contrast warnings');
    fireEvent.change(field('Text'), { target: { value: getPalette('sky-high').ui.bg } });
    expect(screen.getByRole('status')).toHaveTextContent(/\d+ contrast warnings? — you can still save/);
    expect(getCustomTheme(id)?.palette.ui.text).toBe(getPalette('sky-high').ui.bg);
  });

  it('says when the theme being edited is not the applied one, and Apply then applies it', () => {
    const id = makeTheme('Mine');
    open(); // Default is applied
    fireEvent.click(row(id));
    expect(screen.getByText(/not applied, so the page does not show these edits yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(getHudThemeId()).toBe(id);
    expect(screen.getByRole('button', { name: 'Applied' })).toBeDisabled();
    expect(screen.queryByText(/not applied/)).not.toBeInTheDocument();
  });

  it('a store that refuses the write says so and does not move the history', () => {
    openWithTheme();
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      fireEvent.change(field('Accent'), { target: { value: '#445566' } });
    } finally {
      spy.mockRestore();
    }
    expect(screen.getByRole('alert')).toHaveTextContent('could not be saved');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  it('an undo that cannot be written says so and leaves the stored colours and the history as they were', () => {
    const { id } = openWithTheme();
    fireEvent.change(field('Accent'), { target: { value: '#445566' } });
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    } finally {
      spy.mockRestore();
    }
    expect(screen.getByRole('alert')).toHaveTextContent('could not be saved');
    expect(getCustomTheme(id)?.palette.ui.accent).toBe('#445566');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled();
  });

  it('a rename that cannot be written says so and keeps the old name', () => {
    const { id } = openWithTheme();
    const name = screen.getByLabelText('Name') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Renamed' } });
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      fireEvent.blur(name);
    } finally {
      spy.mockRestore();
    }
    expect(screen.getByRole('alert')).toHaveTextContent('could not be saved');
    expect(getCustomTheme(id)?.name).toBe('Mine');
  });

  it('a key other than Enter in the name field does not leave the field', () => {
    openWithTheme();
    const name = screen.getByLabelText('Name') as HTMLInputElement;
    name.focus();
    fireEvent.keyDown(name, { key: 'a' });
    expect(document.activeElement).toBe(name);
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(document.activeElement).not.toBe(name);
  });

  it('an edit that changes nothing is not a step', () => {
    openWithTheme();
    fireEvent.change(field('Accent'), { target: { value: getPalette('sky-high').ui.accent.toUpperCase() } });
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });
});

describe('ThemeCreatorModal when the store refuses', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['not-loaded', undefined, /could not be read, so nothing was saved/],
    ['bad-theme', 'ui.bg is not a colour', /not saved: ui\.bg is not a colour/],
    ['bad-theme', undefined, /^That theme was not saved\.$/],
  ] as const)('says why a %s refusal (%s) happened and makes no theme', (reason, message, text) => {
    const spy = jest.spyOn(store, 'upsertCustomTheme').mockReturnValue({ ok: false, reason, message });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'New from selected' }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent(text);
    expect(listCustomThemes()).toHaveLength(0);
  });

  it('says a theme is already gone when the delete finds nothing', () => {
    const id = makeTheme('Mine');
    setHudThemeId(id);
    open();
    jest.spyOn(store, 'removeCustomTheme').mockReturnValue({ ok: false, reason: 'not-found' });
    fireEvent.click(screen.getByRole('button', { name: 'Delete…' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Confirm delete' })).getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('alert')).toHaveTextContent('already gone');
  });

  it('a copy of Slate & Amber is named after it and starts from Dungeon Keep', () => {
    setHudThemeId('slate-amber');
    open();
    fireEvent.click(screen.getByRole('button', { name: 'New from selected' }));
    expect(listCustomThemes()[0].name).toBe('Slate & Amber copy');
    expect(screen.getByRole('alert')).toHaveTextContent('Slate & Amber has no editable colours');
  });
});

describe('ThemeCreatorModal renaming and deleting', () => {
  it('renames on Enter, keeps the palette label in step, and cuts a name over 40 characters', () => {
    const id = makeTheme('Mine');
    setHudThemeId(id);
    open();
    const name = screen.getByLabelText('Name') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'x'.repeat(41) } });
    fireEvent.keyDown(name, { key: 'Enter' });
    fireEvent.blur(name);
    expect(getCustomTheme(id)?.name).toBe('x'.repeat(40));
    expect(getCustomTheme(id)?.palette.label).toBe('x'.repeat(40));
  });

  it('an empty or blank name keeps the old one, and so does the same name', () => {
    const id = makeTheme('Mine');
    setHudThemeId(id);
    open();
    const name = screen.getByLabelText('Name') as HTMLInputElement;
    fireEvent.change(name, { target: { value: '   ' } });
    fireEvent.blur(name);
    expect(getCustomTheme(id)?.name).toBe('Mine');
    expect(name.value).toBe('Mine');
    const stamped = getCustomTheme(id)?.updatedAt;
    fireEvent.change(name, { target: { value: 'Mine' } });
    fireEvent.blur(name);
    expect(getCustomTheme(id)?.updatedAt).toBe(stamped);
  });

  it('leaving the name field without typing saves nothing', () => {
    const id = makeTheme('Mine');
    setHudThemeId(id);
    open();
    const stamped = getCustomTheme(id)?.updatedAt;
    const name = screen.getByLabelText('Name') as HTMLInputElement;
    fireEvent.focus(name);
    fireEvent.blur(name);
    expect(getCustomTheme(id)?.updatedAt).toBe(stamped);
  });

  it('an edit after a rename keeps the new label in the stored palette', () => {
    const id = makeTheme('Mine');
    setHudThemeId(id);
    open();
    const name = screen.getByLabelText('Name') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Renamed' } });
    fireEvent.blur(name);
    fireEvent.change(field('Accent'), { target: { value: '#445566' } });
    expect(getCustomTheme(id)?.palette.label).toBe('Renamed');
  });

  it('Delete asks first: Cancel keeps the theme, Delete removes it and the page falls back to Default if it was applied', () => {
    const id = makeTheme('Mine');
    setHudThemeId(id);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Delete…' }));
    expect(screen.getByRole('group', { name: 'Confirm delete' })).toHaveTextContent('Delete “Mine”?');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(getCustomTheme(id)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Delete…' }));
    act(() => {
      fireEvent.click(within(screen.getByRole('group', { name: 'Confirm delete' })).getByRole('button', { name: 'Delete' }));
    });
    expect(getCustomTheme(id)).toBeUndefined();
    expect(getHudThemeId()).toBe('default');
    expect(within(picker()).getByRole('radio', { checked: true })).toBe(row('default'));
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
  });

  it('says so when the browser refuses the delete, and keeps the theme', () => {
    const id = makeTheme('Mine');
    setHudThemeId(id);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Delete…' }));
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      fireEvent.click(within(screen.getByRole('group', { name: 'Confirm delete' })).getByRole('button', { name: 'Delete' }));
    } finally {
      spy.mockRestore();
    }
    expect(screen.getByRole('alert')).toHaveTextContent('could not be deleted');
    expect(getCustomTheme(id)).toBeDefined();
  });

  it('a theme deleted from somewhere else while selected moves the selection to the theme in use', () => {
    const id = makeTheme('Mine');
    setHudThemeId(id);
    open();
    act(() => {
      // another window removes it
      window.localStorage.setItem('shatteredArchive.customThemes.v1', '[]');
      resetCustomThemeStoreForTests();
      window.dispatchEvent(new Event('noop'));
      upsertCustomTheme({ id: makeCustomThemeId(), name: 'Other', palette: getPalette('sky-high'), updatedAt: 2 });
    });
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    expect(within(picker()).getByRole('radio', { checked: true })).toBe(row('default'));
  });
});
