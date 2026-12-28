import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { MainMenuBar } from './MainMenuBar';

// jest maps every .scss import to `{}`, so under jest every CSS-module class is `undefined` and a menu that is always in the DOM would look
// the same open and closed (RTEST-01). This file gives the menu's stylesheet an identity mock (each class name is its own key), so the open
// state can be read from the `subMenuOpen` class the component really sets.
jest.mock('../styles/MainMenuBar.module.scss', () => ({
  __esModule: true,
  default: new Proxy({}, { get: (_t, key) => (typeof key === 'string' ? key : undefined) }),
}));
// The Settings items and their real modals are tested in MainMenuBar.settings.test.tsx.
jest.mock('./GraphicsSettingsModal', () => ({
  __esModule: true,
  default: () => null,
  GraphicsSettingsModal: () => null,
}));
jest.mock('./AudioSettingsModal', () => ({ __esModule: true, default: () => null, AudioSettingsModal: () => null }));
jest.mock('./AccessibilitySettingsModal', () => ({
  __esModule: true,
  default: () => null,
  AccessibilitySettingsModal: () => null,
}));

const HANDLERS = [
  'onOpenCustomStyles',
  'onOpenScriptSandbox',
  'onOpenConnect',
  'onOpenAccount',
  'onOpenPlugins',
  'onOpenLibrary',
  'onOpenEquipment',
  'onOpenPanels',
  'onOpenAutoLeveling',
  'onOpenIdentifyObject',
  'onOpenCreatureLore',
  'onOpenScriptingHelp',
] as const;
type HandlerName = (typeof HANDLERS)[number];

function renderBar() {
  const spies = Object.fromEntries(HANDLERS.map((name) => [name, jest.fn()])) as Record<HandlerName, jest.Mock>;
  const view = render(<MainMenuBar {...spies} />);
  return { spies, ...view };
}

/** The sub menu that belongs to a root menu item such as "File". */
function subMenuOf(root: string): HTMLElement {
  const rootEl = screen.getByText(root);
  const sub = Array.from(rootEl.children).find((child) => child.classList.contains('subMenu'));
  if (!sub) throw new Error(`no sub menu under ${root}`);
  return sub as HTMLElement;
}
const isOpen = (root: string) => subMenuOf(root).classList.contains('subMenuOpen');

const ROOTS = ['File', 'Game', 'Plugins', 'Contribute', 'External', 'Help'] as const;

describe('MainMenuBar — the style mock makes open and closed visible (RTEST-01)', () => {
  it('shows a closed sub menu without the open class and an open one with it', () => {
    renderBar();
    expect(isOpen('File')).toBe(false);
    fireEvent.click(screen.getByText('File'));
    expect(isOpen('File')).toBe(true);
  });
});

describe('MainMenuBar — each item opens its window and closes the menu', () => {
  const ITEMS: Array<[root: (typeof ROOTS)[number], label: string, handler: HandlerName]> = [
    ['File', 'Connect…', 'onOpenConnect'],
    ['File', 'Account…', 'onOpenAccount'],
    ['Game', 'Script Sandbox…', 'onOpenScriptSandbox'],
    ['Game', 'Custom Styles…', 'onOpenCustomStyles'],
    ['Game', 'Library (Notes & Books)…', 'onOpenLibrary'],
    ['Game', 'Equipment…', 'onOpenEquipment'],
    ['Game', 'Panels…', 'onOpenPanels'],
    ['Game', 'Autopilot…', 'onOpenAutoLeveling'],
    ['Plugins', 'Manage Plugins…', 'onOpenPlugins'],
    ['Contribute', 'Identify Object…', 'onOpenIdentifyObject'],
    ['Contribute', 'Creature Lore…', 'onOpenCreatureLore'],
    ['Help', 'Scripting…', 'onOpenScriptingHelp'],
  ];

  it.each(ITEMS)('%s > %s calls only %s once, closes the menu and does not reopen it', (root, label, handler) => {
    const { spies } = renderBar();
    fireEvent.click(screen.getByText(root));
    expect(isOpen(root)).toBe(true);

    fireEvent.click(screen.getByText(label));

    expect(spies[handler]).toHaveBeenCalledTimes(1);
    for (const other of HANDLERS) {
      if (other !== handler) expect(spies[other]).not.toHaveBeenCalled();
    }
    // the click does not bubble into the root toggle, which would flip the menu open again
    expect(isOpen(root)).toBe(false);
  });
});

describe('MainMenuBar — stacking', () => {
  it('raises the bar above floating windows only while a menu is open', () => {
    renderBar();
    const bar = screen.getByText('File').parentElement as HTMLElement;
    expect(bar.style.zIndex).toBe('');

    fireEvent.click(screen.getByText('File'));
    expect(Number(bar.style.zIndex)).toBeGreaterThan(5000);

    fireEvent.click(screen.getByText('File'));
    expect(bar.style.zIndex).toBe('');
  });
});

describe('MainMenuBar — the root menus', () => {
  it.each(ROOTS)('%s opens on a click and closes on a second click', (root) => {
    renderBar();
    fireEvent.click(screen.getByText(root));
    expect(isOpen(root)).toBe(true);
    for (const other of ROOTS) {
      if (other !== root) expect(isOpen(other)).toBe(false);
    }
    fireEvent.click(screen.getByText(root));
    expect(isOpen(root)).toBe(false);
  });

  it('closes the open menu when another root is chosen', () => {
    renderBar();
    fireEvent.click(screen.getByText('File'));
    fireEvent.click(screen.getByText('Game'));
    expect(isOpen('File')).toBe(false);
    expect(isOpen('Game')).toBe(true);
  });

  it('resets the Settings sub menu when the Game menu is closed or another root is chosen', () => {
    renderBar();
    const settingsOpen = () =>
      screen.getByText('Settings').querySelector('.subMenuLevel2')!.classList.contains('subMenuOpen');

    fireEvent.click(screen.getByText('Game'));
    fireEvent.click(screen.getByText('Settings'));
    expect(settingsOpen()).toBe(true);
    fireEvent.click(screen.getByText('Game'));
    expect(settingsOpen()).toBe(false);

    fireEvent.click(screen.getByText('Game'));
    fireEvent.click(screen.getByText('Settings'));
    expect(settingsOpen()).toBe(true);
    fireEvent.click(screen.getByText('File'));
    expect(settingsOpen()).toBe(false);
  });
});

describe('MainMenuBar — a click outside the bar', () => {
  it('closes the open menu when the click lands on the page body', () => {
    renderBar();
    fireEvent.click(screen.getByText('File'));
    expect(isOpen('File')).toBe(true);
    fireEvent.click(document.body);
    expect(isOpen('File')).toBe(false);
  });

  it('closes the open menu when the click target is the window itself, which is not a DOM node', () => {
    renderBar();
    fireEvent.click(screen.getByText('Game'));
    fireEvent.click(window);
    expect(isOpen('Game')).toBe(false);
  });

  it('keeps the menu open for a click on the bar itself, outside any item', () => {
    renderBar();
    fireEvent.click(screen.getByText('File'));
    fireEvent.click(document.querySelector('.menuBar')!);
    expect(isOpen('File')).toBe(true);
  });

  it('removes its window listener when the bar is unmounted', () => {
    const add = jest.spyOn(window, 'addEventListener');
    const remove = jest.spyOn(window, 'removeEventListener');
    try {
      const view = renderBar();
      const lastAdded = add.mock.calls.filter(([type]) => type === 'click').pop()?.[1];
      expect(lastAdded).toBeDefined();
      view.unmount();
      expect(remove.mock.calls.some(([type, fn]) => type === 'click' && fn === lastAdded)).toBe(true);

      // a click that was already on its way to the old listener finds no bar and does nothing (no error, no state update)
      const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        expect(() => (lastAdded as EventListener)(new MouseEvent('click'))).not.toThrow();
        expect(errors).not.toHaveBeenCalled();
      } finally {
        errors.mockRestore();
      }
    } finally {
      add.mockRestore();
      remove.mockRestore();
    }
  });
});

describe('MainMenuBar — the external links', () => {
  const LINKS: Array<[root: (typeof ROOTS)[number], name: string, href: string]> = [
    ['External', 'Open Shattered Archive', 'https://shatteredarchive.com/'],
    ['External', 'Github', 'https://github.com/ShatteredArchive/Shattered-Archive'],
    ['Help', 'Sponsor', 'https://github.com/sponsors/TournyMasterBot'],
    ['Help', 'Report Bug', 'https://github.com/ShatteredArchive/Shattered-Archive/issues'],
    ['Help', 'Request Feature', 'https://github.com/ShatteredArchive/Shattered-Archive/issues'],
  ];

  it.each(LINKS)(
    '%s > %s opens its address in a new tab without the opener, and leaves the menu open',
    (root, name, href) => {
      renderBar();
      // jsdom would try to navigate on an anchor click; the test only needs the click to reach the page's handlers
      const stop = (ev: Event) => ev.preventDefault();
      document.addEventListener('click', stop);
      try {
        const link = screen.getByRole('link', { name });
        expect(link).toHaveAttribute('href', href);
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');

        fireEvent.click(screen.getByText(root));
        fireEvent.click(link);
        expect(isOpen(root)).toBe(true);
      } finally {
        document.removeEventListener('click', stop);
      }
    },
  );
});
