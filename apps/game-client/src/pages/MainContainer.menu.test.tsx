// MainContainer's wiring of the menu: each item reaches its opener or window, and the Custom Styles modal's callbacks do what their buttons say.
// Only that wiring is under test, so the heavy windows are stubs (testing/windowStub.tsx); the Custom Styles modal is the real one.
import { mockMain, mockStyle, resetMainContainerHarness } from '../testing/mainContainerHarness';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MainContainer } from './MainContainer';

/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('../components/AutoLevelingWizard', () => require('../testing/windowStub').windowStubModule('autopilot'));
jest.mock('../components/QuestWindow', () => require('../testing/windowStub').windowStubModule('quest'));
jest.mock('../components/UserScriptSandboxModal', () => require('../testing/windowStub').windowStubModule('sandbox'));
jest.mock('../components/PluginsModal', () => require('../testing/windowStub').windowStubModule('plugins'));
jest.mock('../components/ContributeIdentifyModal', () => require('../testing/windowStub').windowStubModule('identify'));
jest.mock('../components/ContributeCreatureLoreModal', () => require('../testing/windowStub').windowStubModule('lore'));
jest.mock('../components/ScriptingHelpModal', () =>
  require('../testing/windowStub').windowStubModule('scripting-help'),
);
/* eslint-enable @typescript-eslint/no-require-imports */

async function renderPage() {
  const view = render(<MainContainer />);
  await screen.findByText('classic-shell');
  return view;
}

beforeEach(() => resetMainContainerHarness());

describe('MainContainer — menu items that call an opener of the page hooks', () => {
  const OPENERS: Array<[label: string, spy: () => jest.Mock]> = [
    ['Connect…', () => mockMain.openConnectModal],
    ['Account…', () => mockMain.openAccountModal],
    ['Library (Notes & Books)…', () => mockMain.openLibraryModal],
    ['Equipment…', () => mockMain.openEquipmentModal],
    ['Custom Styles…', () => mockStyle.openStyleModal],
  ];

  it.each(OPENERS)('%s calls its own opener once and no other', async (label, spy) => {
    await renderPage();

    fireEvent.click(screen.getByText(label));

    expect(spy()).toHaveBeenCalledTimes(1);
    for (const [, other] of OPENERS) {
      if (other() !== spy()) expect(other()).not.toHaveBeenCalled();
    }
  });
});

describe('MainContainer — menu items that open a window the page owns', () => {
  const WINDOWS: Array<[label: string, window: string]> = [
    ['Autopilot…', 'autopilot'],
    ['Quest…', 'quest'],
    ['Script Sandbox…', 'sandbox'],
    ['Manage Plugins…', 'plugins'],
    ['Identify Object…', 'identify'],
    ['Creature Lore…', 'lore'],
    ['Scripting…', 'scripting-help'],
  ];
  const dialog = (name: string) => screen.queryByRole('dialog', { name: `${name}-stub` });

  it.each(WINDOWS)('%s opens only its own window, and the window closes itself', async (label, name) => {
    await renderPage();
    expect(screen.queryAllByRole('dialog')).toHaveLength(0);

    fireEvent.click(screen.getByText(label));

    expect(dialog(name)).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    fireEvent.click(screen.getByText(`close-${name}-stub`));
    expect(dialog(name)).toBeNull();
  });

  it('keeps each window independent: opening a second leaves the first open, and closing one leaves the other', async () => {
    await renderPage();

    fireEvent.click(screen.getByText('Script Sandbox…'));
    fireEvent.click(screen.getByText('Manage Plugins…'));
    expect(dialog('sandbox')).toBeInTheDocument();
    expect(dialog('plugins')).toBeInTheDocument();

    fireEvent.click(screen.getByText('close-sandbox-stub'));
    expect(dialog('sandbox')).toBeNull();
    expect(dialog('plugins')).toBeInTheDocument();
  });

  it('opens a window again after it was closed', async () => {
    await renderPage();

    fireEvent.click(screen.getByText('Creature Lore…'));
    fireEvent.click(screen.getByText('close-lore-stub'));
    fireEvent.click(screen.getByText('Creature Lore…'));

    expect(dialog('lore')).toBeInTheDocument();
  });
});

describe('MainContainer — the Custom Styles modal callbacks', () => {
  async function openWithDraft() {
    mockStyle.isStyleModalOpen = true;
    mockStyle.userCssApplied = 'body { color: red; }';
    mockStyle.userCssDraft = 'body { color: blue; }';
    await renderPage();
    expect(screen.getByRole('dialog', { name: 'Custom CSS overrides' })).toBeInTheDocument();
  }
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  it('Save & Apply saves the draft, then closes the modal', async () => {
    await openWithDraft();

    press('Save & Apply');

    expect(mockStyle.saveUserCss).toHaveBeenCalledTimes(1);
    expect(mockStyle.saveUserCss).toHaveBeenCalledWith('body { color: blue; }');
    expect(mockStyle.closeStyleModal).toHaveBeenCalledTimes(1);
    expect(mockStyle.discardDraft).not.toHaveBeenCalled();
  });

  // Pinned as built: Preview persists the draft exactly as Save & Apply does (MainContainer.tsx onPreview). Raised to the owner, not changed here.
  it('Preview also saves the draft, then closes the modal', async () => {
    await openWithDraft();

    press('Preview');

    expect(mockStyle.saveUserCss).toHaveBeenCalledWith('body { color: blue; }');
    expect(mockStyle.closeStyleModal).toHaveBeenCalledTimes(1);
  });

  // Pinned as built: the modal's Discard button calls onDiscardDraft and then onClose, and MainContainer closes the modal in both, so
  // closeStyleModal runs twice. Harmless today (closing is idempotent); noted so a closer with side effects would be caught here.
  it('Discard Draft discards first, then closes (the close runs in both the discard and the close callback), and saves nothing', async () => {
    await openWithDraft();

    press('Discard Draft');

    expect(mockStyle.discardDraft).toHaveBeenCalledTimes(1);
    expect(mockStyle.closeStyleModal).toHaveBeenCalledTimes(2);
    expect(mockStyle.discardDraft.mock.invocationCallOrder[0]).toBeLessThan(
      mockStyle.closeStyleModal.mock.invocationCallOrder[0],
    );
    expect(mockStyle.saveUserCss).not.toHaveBeenCalled();
  });

  it('Cancel and the close cross only close the modal', async () => {
    await openWithDraft();

    press('Cancel');
    press('×');

    expect(mockStyle.closeStyleModal).toHaveBeenCalledTimes(2);
    expect(mockStyle.saveUserCss).not.toHaveBeenCalled();
    expect(mockStyle.discardDraft).not.toHaveBeenCalled();
  });

  it('hands every keystroke to the page, and Save & Apply uses the latest text even before the page has re-rendered with it', async () => {
    await openWithDraft();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'body { color: green; }' } });
    expect(mockStyle.setUserCssDraft).toHaveBeenCalledWith('body { color: green; }');

    press('Save & Apply');
    expect(mockStyle.saveUserCss).toHaveBeenCalledWith('body { color: green; }');
  });
});
