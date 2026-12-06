import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { parseCustomThemeDocument, serializeCustomThemeDocument } from '../../features/hudLayout/customThemeDocument';
import { getCustomTheme, listCustomThemes, resetCustomThemeStoreForTests, upsertCustomTheme } from '../../features/hudLayout/customThemeStore';
import { CUSTOM_THEME_MAX_COUNT, makeCustomThemeId, type CustomTheme } from '../../features/hudLayout/customThemeTypes';
import { getPalette } from '../../features/hudLayout/themePalettes';
import { THEME_EXPORT_FILE_NAME, ThemeTransfer } from './ThemeTransfer';

function make(name: string, updatedAt = 5, id: string = makeCustomThemeId()): CustomTheme {
  return { id: id as CustomTheme['id'], name, updatedAt, palette: { ...JSON.parse(JSON.stringify(getPalette('sky-high'))), label: name } };
}
const keep = (t: CustomTheme) => upsertCustomTheme(t, { keepUpdatedAt: true });
const doc = (themes: unknown[], over: Record<string, unknown> = {}) => JSON.stringify({ format: 'shattered-archive-themes', version: 1, themes, ...over });

beforeEach(() => {
  window.localStorage.clear();
  resetCustomThemeStoreForTests();
});

/** Renders with the store's current list, the way the creator window does (it re-renders on every store change). */
function show(props: Partial<React.ComponentProps<typeof ThemeTransfer>> = {}) {
  const view = render(<ThemeTransfer themes={listCustomThemes()} {...props} />);
  const again = (next: Partial<React.ComponentProps<typeof ThemeTransfer>> = {}) => view.rerender(<ThemeTransfer themes={listCustomThemes()} {...props} {...next} />);
  return { ...view, again };
}
const paste = (text: string) => {
  fireEvent.change(screen.getByLabelText('Theme text to import'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Read pasted text' }));
};
const review = () => screen.getByRole('group', { name: 'Import review' });

describe('ThemeTransfer export', () => {
  it('downloads every theme as shattered-archive-themes.json, in the text the parser reads back', () => {
    const a = make('A');
    const b = make('B');
    keep(a);
    keep(b);
    const download = jest.fn();
    show({ download });

    fireEvent.click(screen.getByRole('button', { name: 'Download file' }));

    expect(download).toHaveBeenCalledTimes(1);
    const [fileName, text] = download.mock.calls[0] as [string, string];
    expect(fileName).toBe(THEME_EXPORT_FILE_NAME);
    expect(fileName).toBe('shattered-archive-themes.json');
    const back = parseCustomThemeDocument(text);
    expect(back.rejected).toEqual([]);
    expect(back.themes.map((t) => t.name)).toEqual(['A', 'B']);
    expect(text).toBe(serializeCustomThemeDocument(listCustomThemes()));
    expect(screen.getByRole('status')).toHaveTextContent('Saved 2 theme(s) to shattered-archive-themes.json.');
  });

  it('exports only the selected theme when asked, and offers that choice only while a custom theme is selected', () => {
    const a = make('A');
    const b = make('B');
    keep(a);
    keep(b);
    const download = jest.fn();
    const { again } = show({ download });
    const select = screen.getByLabelText('Export') as HTMLSelectElement;
    expect(within(select).getByRole('option', { name: 'Selected theme' })).toBeDisabled();

    again({ selected: b });
    fireEvent.change(select, { target: { value: 'selected' } });
    fireEvent.click(screen.getByRole('button', { name: 'Download file' }));
    expect(parseCustomThemeDocument((download.mock.calls[0] as [string, string])[1]).themes.map((t) => t.name)).toEqual(['B']);

    // the selection moves to a built-in theme: the control falls back to all themes and says so
    again({ selected: undefined });
    expect(select.value).toBe('all');
    fireEvent.click(screen.getByRole('button', { name: 'Download file' }));
    expect(parseCustomThemeDocument((download.mock.calls[1] as [string, string])[1]).themes).toHaveLength(2);
  });

  it('has nothing to export without custom themes: both buttons are disabled', () => {
    show();
    expect(screen.getByRole('button', { name: 'Download file' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Copy text' })).toBeDisabled();
  });

  it('copies the same text to the clipboard, and says when the browser refuses', async () => {
    keep(make('A'));
    const copy = jest.fn().mockResolvedValue(undefined);
    show({ copy });
    fireEvent.click(screen.getByRole('button', { name: 'Copy text' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Copied 1 theme(s) as text.'));
    expect(copy).toHaveBeenCalledWith(serializeCustomThemeDocument(listCustomThemes()));

    copy.mockRejectedValue(new Error('denied'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy text' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The browser would not copy to the clipboard. Use Download file instead.'));
  });

  it('by default downloads through a temporary link with the file name, and copies through the browser clipboard', async () => {
    keep(make('A'));
    const createObjectURL = jest.fn().mockReturnValue('blob:test');
    const revokeObjectURL = jest.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    let downloadName = '';
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadName = this.download;
    });
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    show();

    fireEvent.click(screen.getByRole('button', { name: 'Download file' }));
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(downloadName).toBe('shattered-archive-themes.json');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test');
    expect(document.querySelector('a[download]')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Copy text' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(serializeCustomThemeDocument(listCustomThemes())));

    // a browser with no clipboard: the copy fails with the message, nothing throws
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Copy text' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('would not copy'));
    click.mockRestore();
  });
});

describe('ThemeTransfer import', () => {
  it('reads pasted text, shows what Import will do BEFORE changing anything, and Import then adds the theme', () => {
    const fresh = make('Fresh');
    show();
    paste(doc([fresh]));

    expect(within(review()).getByText('New: Fresh')).toBeInTheDocument();
    expect(listCustomThemes()).toHaveLength(0);

    fireEvent.click(within(review()).getByRole('button', { name: 'Import' }));

    expect(getCustomTheme(fresh.id)?.name).toBe('Fresh');
    expect(screen.getByRole('status')).toHaveTextContent('Imported 1 theme(s): 1 new.');
    expect(screen.queryByRole('group', { name: 'Import review' })).not.toBeInTheDocument();
    expect((screen.getByLabelText('Theme text to import') as HTMLTextAreaElement).value).toBe('');
  });

  it('imports from a file, and the same file can be chosen again', async () => {
    const fresh = make('From file');
    show();
    const input = screen.getByLabelText('Import from file') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([doc([fresh])], 'themes.json', { type: 'application/json' })] } });
    await waitFor(() => expect(within(review()).getByText('New: From file')).toBeInTheDocument());
    fireEvent.click(within(review()).getByRole('button', { name: 'Import' }));
    expect(getCustomTheme(fresh.id)).toBeDefined();
    expect(input.value).toBe('');
  });

  it('says a file that cannot be read cannot be read, and ignores an empty choice', async () => {
    show();
    const input = screen.getByLabelText('Import from file') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    const readAsText = jest.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) {
      this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>);
    });
    fireEvent.change(input, { target: { files: [new File(['x'], 'themes.json')] } });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('That file could not be read.'));
    readAsText.mockRestore();
  });

  it('imports the good themes of a file with one bad one, and lists the bad one by position and reason (E13)', () => {
    const good = make('Good');
    const bad = JSON.parse(JSON.stringify(make('Bad')));
    bad.palette.ui.bg = 'red; } body { display: none';
    show();
    paste(doc([good, bad]));

    expect(within(review()).getByText('New: Good')).toBeInTheDocument();
    const rejected = within(review()).getByRole('list', { name: 'Themes that cannot be imported' });
    expect(rejected).toHaveTextContent('Theme 2 is skipped:');
    expect(rejected).toHaveTextContent('ui.bg');
    // the palette id the reader puts in front of its reasons is not shown
    expect(rejected).not.toHaveTextContent('theme palette');

    fireEvent.click(within(review()).getByRole('button', { name: 'Import' }));
    expect(listCustomThemes().map((t) => t.name)).toEqual(['Good']);
  });

  it('with only bad themes there is nothing to import: the button is disabled and Cancel closes the review without importing', () => {
    const bad = JSON.parse(JSON.stringify(make('Bad')));
    delete bad.palette.hud;
    show();
    paste(doc([bad]));
    expect(within(review()).getByRole('button', { name: 'Import' })).toBeDisabled();
    fireEvent.click(within(review()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'Import review' })).not.toBeInTheDocument();
    expect(listCustomThemes()).toHaveLength(0);
  });

  it.each([
    ['text that is not JSON', 'this is not json', 'not valid JSON'],
    ['a file of another format', JSON.stringify({ format: 'other', version: 1, themes: [] }), 'not a Shattered Archive theme file'],
    ['a newer version', doc([], { version: 2 }), 'newer version'],
    ['more than 30 themes', doc(Array.from({ length: CUSTOM_THEME_MAX_COUNT + 1 }, (_, i) => make(`T${i}`))), 'more than 30 themes'],
  ])('refuses %s with the reason, and imports nothing', (_name, text, reason) => {
    show();
    paste(text);
    expect(screen.getByRole('alert')).toHaveTextContent(reason);
    expect(screen.queryByRole('group', { name: 'Import review' })).not.toBeInTheDocument();
    expect(listCustomThemes()).toHaveLength(0);
  });

  it('scrolls the review (with its Import button) and later the result into view, since the panel sits at the foot of a scrolling list', () => {
    const scrollIntoView = jest.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', { value: scrollIntoView, configurable: true });
    try {
      show();
      expect(scrollIntoView).not.toHaveBeenCalled();
      paste(doc([make('Fresh')]));
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      const calls = scrollIntoView.mock.calls.length;
      fireEvent.click(within(review()).getByRole('button', { name: 'Import' }));
      expect(scrollIntoView.mock.calls.length).toBeGreaterThan(calls);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it('says to paste something first when the box is empty', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Read pasted text' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Paste the theme text first.');
  });

  it('reads text with a byte order mark and Windows line ends (E13)', () => {
    const fresh = make('Windows');
    show();
    paste(`\uFEFF${serializeCustomThemeDocument([fresh]).replace(/\n/g, '\r\n')}`);
    expect(within(review()).getByText('New: Windows')).toBeInTheDocument();
  });

  it('skips an identical theme, replaces with a NEWER copy, and keeps BOTH when the copy is older (E21)', () => {
    const same = make('Same', 5);
    const newer = make('Will be replaced', 5);
    const older = make('Mine', 9);
    [same, newer, older].forEach(keep);
    show();
    paste(doc([same, { ...newer, name: 'Replaced', updatedAt: 8, palette: { ...newer.palette, label: 'Replaced' } }, { ...older, updatedAt: 2, palette: { ...older.palette, ui: { ...older.palette.ui, accent: '#010203' } } }]));

    const items = within(review()).getAllByRole('listitem').map((li) => li.getAttribute('data-action'));
    expect(items).toEqual(['same', 'replace', 'keep-both']);

    fireEvent.click(within(review()).getByRole('button', { name: 'Import' }));

    expect(getCustomTheme(newer.id)?.name).toBe('Replaced');
    expect(getCustomTheme(older.id)?.palette.ui.accent).toBe(getPalette('sky-high').ui.accent);
    expect(listCustomThemes().map((t) => t.name).sort()).toEqual(['Mine', 'Mine (imported)', 'Replaced', 'Same']);
    expect(screen.getByRole('status')).toHaveTextContent('Imported 2 theme(s): 1 replaced, 1 kept as a second theme.');
  });

  it('shows a theme that does not fit under the limit and imports nothing of it', () => {
    for (let i = 0; i < CUSTOM_THEME_MAX_COUNT; i += 1) keep(make(`T${i}`));
    show();
    paste(doc([make('No room')]));
    expect(within(review()).getByText('No room (limit 30), not imported: No room')).toBeInTheDocument();
    expect(within(review()).getByRole('button', { name: 'Import' })).toBeDisabled();
  });

  it('says so when the store refuses a write that was planned with room (another window filled the list meanwhile)', () => {
    const { again } = show();
    paste(doc([make('Late')]));
    for (let i = 0; i < CUSTOM_THEME_MAX_COUNT; i += 1) keep(make(`T${i}`));
    again();
    fireEvent.click(within(review()).getByRole('button', { name: 'Import' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Imported 0 theme(s). 1 could not be saved (too-many).');
    expect(listCustomThemes().map((t) => t.name)).not.toContain('Late');
  });

  it('does not import anything until Import is pressed, and a second paste replaces the review', () => {
    show();
    paste(doc([make('First')]));
    paste(doc([make('Second')]));
    expect(within(review()).queryByText('New: First')).not.toBeInTheDocument();
    expect(within(review()).getByText('New: Second')).toBeInTheDocument();
    act(() => undefined);
    expect(listCustomThemes()).toHaveLength(0);
  });
});
