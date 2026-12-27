import { render, screen, fireEvent, act, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { GraphicsSettingsModal } from './GraphicsSettingsModal';
import { HUD_THEME_IDS, getHudThemeId, setHudThemeId } from '../features/hudLayout/hudThemeStore';
import { THEME_REGISTRY } from '../features/hudLayout/themeRegistry';
import { builtInThemeGroup } from '../features/hudLayout/themeGroups';
import { getTerminalWidth, setTerminalWidth } from '../features/terminal/terminalWidth';
import { getTerminalFont, setTerminalFont } from '../features/terminal/terminalFont';
import { getTerminalWrapMode, setTerminalWrapMode } from '../features/terminal/terminalWrapMode';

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

const fontSizeField = () => screen.getByRole("spinbutton") as HTMLInputElement;
const lineHeightField = () => screen.getByRole("combobox", { name: /Line height/ }) as HTMLSelectElement;
const shownFont = () => [Number(fontSizeField().value), Number(lineHeightField().value)];

describe("GraphicsSettingsModal — stored settings and the window", () => {
  const KEY = "shatteredArchive.graphics.config.v1";

  beforeEach(() => {
    window.localStorage.clear();
    act(() => setTerminalFont({ fontSize: 13, lineHeight: 1.2 }));
  });

  it.each([
    ["the size the terminal is drawn with when nothing was chosen", null],
    ["it still, ignoring the never-applied values older builds stored", JSON.stringify({ fontSize: 12, lineHeight: 18 })],
    ["it for unreadable storage", "{not json"],
  ])("shows %s", (_name, stored) => {
    if (stored) window.localStorage.setItem(KEY, stored);
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);
    expect(shownFont()).toEqual([13, 1.2]);
  });

  it("offers no checkboxes: Prefer WebGL and Enable effects did nothing and are gone", () => {
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("Reset puts the terminal back to its default text", () => {
    act(() => setTerminalFont({ fontSize: 20, lineHeight: 1.5 }));
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    expect(shownFont()).toEqual([13, 1.2]);
    expect(getTerminalFont()).toEqual({ fontSize: 13, lineHeight: 1.2 });
  });

  it("Save brings an out-of-range font size back into range", () => {
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);

    fireEvent.change(fontSizeField(), { target: { value: "99" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(getTerminalFont().fontSize).toBe(32);
    expect(fontSizeField()).toHaveValue(32);
  });

  it("shows the swipe tip only on a narrow screen, following the window size", () => {
    const width = window.innerWidth;
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);
    const resize = (to: number) =>
      act(() => {
        Object.defineProperty(window, "innerWidth", { value: to, configurable: true });
        window.dispatchEvent(new Event("resize"));
      });

    resize(500);
    expect(screen.getByText(/swipe\/scroll the settings pane/)).toBeInTheDocument();
    resize(1200);
    expect(screen.queryByText(/swipe\/scroll the settings pane/)).toBeNull();
    resize(width);
  });

  it("closes on Escape and on the close button, and shows nothing while closed", () => {
    const onClose = jest.fn();
    const { rerender, container } = render(<GraphicsSettingsModal isOpen onClose={onClose} />);

    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "✕" }));
    expect(onClose).toHaveBeenCalledTimes(2);

    rerender(<GraphicsSettingsModal isOpen={false} onClose={onClose} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("GraphicsSettingsModal — line width", () => {
  const lineWidth = () => screen.getByRole("combobox", { name: /Line width/ }) as HTMLSelectElement;

  beforeEach(() => {
    window.localStorage.clear();
    act(() => setTerminalWidth("full"));
  });

  it("offers Full, 80 and 120, and applies a choice at once without Save", () => {
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);
    expect(Array.from(lineWidth().options).map((o) => o.textContent)).toEqual(["Full", "80 columns", "120 columns"]);
    expect(lineWidth().value).toBe("full");

    fireEvent.change(lineWidth(), { target: { value: "120" } });

    expect(getTerminalWidth()).toBe(120);
    expect(lineWidth().value).toBe("120");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("keeps font size and line height as a draft: applied on Save, dropped on Discard", () => {
    act(() => setTerminalFont({ fontSize: 13, lineHeight: 1.2 }));
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);

    fireEvent.change(fontSizeField(), { target: { value: "16" } });
    fireEvent.change(lineHeightField(), { target: { value: "1.4" } });
    expect(getTerminalFont()).toEqual({ fontSize: 13, lineHeight: 1.2 });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(getTerminalFont()).toEqual({ fontSize: 16, lineHeight: 1.4 });

    fireEvent.change(fontSizeField(), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(fontSizeField()).toHaveValue(16);
    expect(getTerminalFont().fontSize).toBe(16);
  });

  it("shows the width already in use when opened", () => {
    act(() => setTerminalWidth(80));
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);
    expect(lineWidth().value).toBe("80");
  });
});

describe("GraphicsSettingsModal — line wrapping", () => {
  const lineWrapping = () => screen.getByRole("combobox", { name: /Line wrapping/ }) as HTMLSelectElement;
  const KEY = "shatteredArchive.terminal.wrap.v1";

  beforeEach(() => {
    window.localStorage.clear();
    act(() => setTerminalWrapMode("word"));
  });
  afterAll(() => act(() => setTerminalWrapMode("word")));

  it("offers word boundaries and anywhere, with word boundaries chosen by default", () => {
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);

    expect(Array.from(lineWrapping().options).map((o) => [o.value, o.textContent])).toEqual([
      ["word", "At word boundaries"],
      ["anywhere", "Anywhere in the line"],
    ]);
    expect(lineWrapping().value).toBe("word");
  });

  it("applies a choice at once without Save, and stores only the one that is not the default", () => {
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);

    fireEvent.change(lineWrapping(), { target: { value: "anywhere" } });

    expect(getTerminalWrapMode()).toBe("anywhere");
    expect(window.localStorage.getItem(KEY)).toBe("anywhere");
    expect(lineWrapping().value).toBe("anywhere");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.change(lineWrapping(), { target: { value: "word" } });

    expect(getTerminalWrapMode()).toBe("word");
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("shows the choice already in use when opened", () => {
    act(() => setTerminalWrapMode("anywhere"));
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);
    expect(lineWrapping().value).toBe("anywhere");
  });

  it("explains the choice under the select, tied to it for screen readers", () => {
    render(<GraphicsSettingsModal isOpen onClose={jest.fn()} />);

    expect(lineWrapping()).toHaveAccessibleDescription(/Moves a word that does not fit to the next line/);
    expect(screen.getByText(/lines already shown stay as they are/)).toBeInTheDocument();
  });
});
