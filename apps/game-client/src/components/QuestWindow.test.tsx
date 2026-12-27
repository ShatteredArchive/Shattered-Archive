import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuestWindow } from './QuestWindow';
import { IDLE_STATUS, type QuestStatus } from '../features/questing/questStatus';
import type { QuestController } from '../features/questing/questController';
import { setQuestWalkProvider } from '../features/questWalk';
import { sharedRouteWindow } from '../features/worldmap/route/routeWindow';
import { CHARACTER_LAYER_PREFIX, resetConfigCacheForTests, USER_LAYER_KEY } from '../features/questing/questConfig';
import { resetCharacterProfileForTests } from '../features/character/characterProfile';
import * as statsIdb from '../features/plugins/core-plugins/questbot-stats-idb';

let mockKey: string | null = null;
const characterListeners = new Set<() => void>();
const setCharacter = (key: string | null) =>
  act(() => {
    mockKey = key;
    characterListeners.forEach((listener) => listener());
  });
jest.mock('../features/character/characterStore', () => ({
  startCharacterStore: jest.fn(),
  // a stable object per character, as the real store keeps (a new one each read would loop useSyncExternalStore)
  getCharacterState: (() => {
    const seen = new Map<string | null, object>();
    return () => {
      if (!seen.has(mockKey))
        seen.set(mockKey, { key: mockKey, name: mockKey ? 'Tester' : null, inGame: mockKey !== null });
      return seen.get(mockKey);
    };
  })(),
  currentCharacterKey: () => mockKey,
  connectionOfCharacter: (key: string) => key.slice(0, key.lastIndexOf('::')),
  subscribeCharacter: (listener: () => void) => {
    characterListeners.add(listener);
    return () => characterListeners.delete(listener);
  },
}));
// the map is not part of this test: a recall room and a graph that answer what the test sets
const mockRecall = jest.fn<string | null, []>(() => null);
const mockOpenGraph = jest.fn();
jest.mock('../features/worldmap/useWorldMap', () => ({
  sharedRecallTracker: () => ({ recallRoomId: () => mockRecall() }),
  openRouteGraph: (...args: unknown[]) => mockOpenGraph(...args),
  // the Elite avoid list reads the map's areas; here the map cannot be read
  sharedWorldMapApi: () => ({ getIndex: async () => ({ ok: false, error: { kind: 'network' } }) }),
}));
jest.mock('../features/plugins/core-plugins/questbot-stats-idb', () => ({
  loadAllTime: jest.fn(),
  loadAllAreaStats: jest.fn(),
  resetStats: jest.fn(),
}));

const CONN = 'conn';
const stats = statsIdb as jest.Mocked<typeof statsIdb>;

const fakeController = (
  start: ReturnType<typeof jest.fn> = jest.fn(() => ({ ok: true })),
  resume: ReturnType<typeof jest.fn> = jest.fn(() => ({ ok: true })),
) =>
  ({ start, resume, stop: jest.fn() }) as unknown as QuestController & {
    start: jest.Mock;
    resume: jest.Mock;
    stop: jest.Mock;
  };

function mount(
  status: Partial<QuestStatus> = {},
  controller: QuestController | null = fakeController(),
  onClose = jest.fn(),
) {
  const merged: QuestStatus = { ...IDLE_STATUS, home: { home: 'shadow', source: 'affiliation' }, ...status };
  const view = render(
    <QuestWindow isOpen onClose={onClose} connectionId={CONN} status={merged} controller={controller} />,
  );
  return { ...view, onClose };
}

beforeEach(() => {
  localStorage.clear();
  resetConfigCacheForTests();
  resetCharacterProfileForTests();
  mockKey = `${CONN}::tester`;
  setQuestWalkProvider(() => ({ guideOn: () => true }) as never);
  stats.loadAllTime.mockResolvedValue({
    questCount: 0,
    totalQp: 0,
    totalGold: 0,
    totalQuestMs: 0,
    sessionCount: 0,
    firstQuestAt: 0,
    totalCycleMs: 0,
    cycleQp: 0,
  });
  stats.loadAllAreaStats.mockResolvedValue([]);
  stats.resetStats.mockResolvedValue(undefined);
});

afterEach(() => setQuestWalkProvider(null));

describe('QuestWindow: closed and open', () => {
  it('draws nothing when closed', () => {
    const { container } = render(
      <QuestWindow isOpen={false} onClose={jest.fn()} connectionId={CONN} status={IDLE_STATUS} controller={null} />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens on the Run tab and sends nothing by opening', () => {
    const controller = fakeController();
    mount({}, controller);
    expect(screen.getByRole('dialog', { name: 'Quest' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Run' })).toHaveAttribute('aria-selected', 'true');
    expect(controller.start).not.toHaveBeenCalled();
    expect(controller.stop).not.toHaveBeenCalled();
  });

  it('closes with the close button and with Escape', () => {
    const { onClose } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('leaves the game input usable: no backdrop, no focus taken, and typing outside it is not swallowed', () => {
    const outside = document.createElement('input');
    document.body.appendChild(outside);
    const heard = jest.fn();
    outside.addEventListener('keydown', heard);
    mount();
    const dialog = screen.getByRole('dialog', { name: 'Quest' });
    expect(dialog.parentElement).toBe(document.body); // nothing wraps it: no backdrop to catch clicks and keys
    expect(document.activeElement).not.toBe(dialog);
    fireEvent.keyDown(outside, { key: 'a' });
    expect(heard).toHaveBeenCalledTimes(1);
    outside.remove();
  });

  it('is placed by its saved position and size', () => {
    mount();
    const dialog = screen.getByRole('dialog', { name: 'Quest' });
    expect(dialog.style.position).toBe('fixed');
    expect(dialog.style.width).not.toBe('');
    expect(dialog.style.left).not.toBe('');
  });

  it('does not close when the window itself is clicked', () => {
    const { onClose } = mount();
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('QuestWindow: the header and Start and Stop', () => {
  it('names the character and the home with where it came from', () => {
    mount();
    expect(screen.getByText('Tester')).toBeInTheDocument();
    expect(screen.getByText('Shadow (from your clan or kingdom)')).toBeInTheDocument();
  });

  it('says what was seen of the character: level, race and class, or that nothing was yet', () => {
    const view = mount();
    expect(screen.getByText('not seen yet')).toBeInTheDocument();
    view.unmount();
    localStorage.setItem(
      'character-profile-v1',
      JSON.stringify({
        characters: { [`${CONN}::tester`]: { level: 44, className: 'Cleric', raceName: 'Dwarf', seenAt: 1 } },
      }),
    );
    resetCharacterProfileForTests();
    mount();
    expect(screen.getByText('level 44 Dwarf Cleric')).toBeInTheDocument();
  });

  it('shows no seen line with no character in the game', () => {
    mockKey = null;
    mount();
    expect(screen.queryByText(/Seen:/)).not.toBeInTheDocument();
  });

  it('starts through the controller and stops through it', () => {
    const controller = fakeController();
    const { rerender } = mount({}, controller);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(controller.start).toHaveBeenCalledTimes(1);

    rerender(
      <QuestWindow
        isOpen
        onClose={jest.fn()}
        connectionId={CONN}
        status={{ ...IDLE_STATUS, running: true, active: true, home: { home: 'shadow', source: 'choice' } }}
        controller={controller}
      />,
    );
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(controller.stop).toHaveBeenCalledTimes(1);
  });

  it('resumes through the controller, not as a start, and is disabled while the bot runs', () => {
    const controller = fakeController();
    const { rerender } = mount({}, controller);
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(controller.resume).toHaveBeenCalledTimes(1);
    expect(controller.start).not.toHaveBeenCalled();

    rerender(
      <QuestWindow
        isOpen
        onClose={jest.fn()}
        connectionId={CONN}
        status={{ ...IDLE_STATUS, running: true, active: true, home: { home: 'shadow', source: 'choice' } }}
        controller={controller}
      />,
    );
    expect(screen.getByRole('button', { name: 'Resume' })).toBeDisabled();
  });

  it('shows the reason a resume was refused', () => {
    mount({}, fakeController(undefined, jest.fn(() => ({ ok: false, reason: 'held' }))));
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(screen.getByText(/Automation is stopped/)).toBeInTheDocument();
  });

  it('disables Resume where Start is disabled: no character, no home, no controller', () => {
    mockKey = null;
    const view = mount({}, fakeController());
    expect(screen.getByRole('button', { name: 'Resume' })).toBeDisabled();
    view.unmount();
    mockKey = `${CONN}::tester`;
    const noHome = mount({ home: { home: null } });
    expect(screen.getByRole('button', { name: 'Resume' })).toBeDisabled();
    noHome.unmount();
    mount({}, null);
    expect(screen.getByRole('button', { name: 'Resume' })).toBeDisabled();
  });

  it('shows the reason a start was refused', () => {
    mount({}, fakeController(jest.fn(() => ({ ok: false, reason: 'guide-off' }))));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByText(/Guide me for quests/)).toBeInTheDocument();
  });

  it('shows the held reason after a start the gate holds', () => {
    const controller = fakeController(jest.fn(() => ({ ok: false, reason: 'held' })));
    mount({}, controller);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByText(/Automation is stopped/)).toBeInTheDocument();
  });

  it('disables Start with a visible reason when no character is in the game', () => {
    mockKey = null;
    const controller = fakeController();
    mount({}, controller);
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    expect(screen.getByText('Log a character in to start.')).toBeInTheDocument();
    expect(screen.getByText('none in the game')).toBeInTheDocument();
  });

  it('disables Start with a visible reason when no home is known', () => {
    mount({ home: { home: null } });
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    expect(screen.getByText('No home is known. Choose one in the Routes tab.')).toBeInTheDocument();
  });

  it('disables Start before the controller is ready', () => {
    mount({}, null);
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    expect(screen.getByText('Not ready yet.')).toBeInTheDocument();
  });

  it('says whether the bot is running, waiting or stopped', () => {
    const { rerender } = mount();
    expect(screen.getByText('stopped')).toBeInTheDocument();
    const again = (status: Partial<QuestStatus>) =>
      rerender(
        <QuestWindow
          isOpen
          onClose={jest.fn()}
          connectionId={CONN}
          status={{ ...IDLE_STATUS, home: { home: 'shadow', source: 'choice' }, ...status }}
          controller={fakeController()}
        />,
      );
    again({ running: true, active: true });
    expect(screen.getByText('running')).toBeInTheDocument();
    again({ running: true, active: false });
    expect(screen.getByText('waiting')).toBeInTheDocument();
  });
});

describe('QuestWindow: the tabs', () => {
  it('marks only the open tab as selected', () => {
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Shopping' }));
    expect(screen.getByRole('tab', { name: 'Shopping' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Run' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByLabelText('Gem pouch')).toBeInTheDocument();
  });

  it('shows the settings of each tab', () => {
    mount();
    const fieldOf: Array<[string, string]> = [
      ['Quests', 'Quest difficulty'],
      ['Routes', 'Home location'],
      ['Shopping', 'Gem pouch'],
      ['Safety', 'Refresh command'],
    ];
    for (const [tab, label] of fieldOf) {
      fireEvent.click(screen.getByRole('tab', { name: tab }));
      expect(screen.getAllByLabelText(label).length).toBeGreaterThan(0);
    }
  });

  it('says on the Shopping tab whether the home has a gem store', () => {
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Shopping' }));
    expect(screen.getByText(/Gem store for Shadow: the way is known/)).toBeInTheDocument();
  });

  it('says there is no gem stop for a home without a store', () => {
    mount({ home: { home: 'wargar', source: 'choice' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Shopping' }));
    expect(screen.getByText(/none set, so there is no stop/)).toBeInTheDocument();
  });

  it('shows the guide requirement on the Quests tab and opens the route window from it', () => {
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Quests' }));
    expect(screen.getByText('on')).toBeInTheDocument();
    const open = jest.spyOn(sharedRouteWindow(), 'open');
    fireEvent.click(screen.getByRole('button', { name: 'Open the route window' }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('says the guide is off when the route feature is off or not registered', () => {
    setQuestWalkProvider(null);
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Quests' }));
    expect(screen.getByText('off')).toBeInTheDocument();
  });

  it('lists the safety gates as facts', () => {
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Safety' }));
    expect(screen.getByText(/emergency stop ends the run at once/)).toBeInTheDocument();
    expect(screen.getByText(/Three bad quests in a row/)).toBeInTheDocument();
  });
});

describe('QuestWindow: the route check on the Routes tab', () => {
  it("checks the home's walk over the map from the recall room", async () => {
    mockRecall.mockReturnValue('r1');
    mockOpenGraph.mockResolvedValue({
      expand: async (id: string) => ({
        ok: true,
        node: {
          id,
          areaId: 'a',
          edges: [
            { to: id + 'x', dir: 'SE', kind: 'exit' },
            { to: id + 'y', dir: 'E', kind: 'exit' },
            { to: id + 'z', dir: 'S', kind: 'exit' },
            { to: id + 'w', dir: 'W', kind: 'exit' },
            { to: id + 'n', dir: 'N', kind: 'exit' },
            { to: id + 'q', dir: 'NW', kind: 'exit' },
          ],
        },
      }),
      titleOf: (id: string) => `Room ${id}`,
    });
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Routes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    expect(await screen.findByLabelText('Check result')).toHaveTextContent('every link confirmed');
    expect(mockOpenGraph).toHaveBeenCalledTimes(1);
  });

  it('asks for a home first when none is known', () => {
    mount({ home: { home: null } });
    fireEvent.click(screen.getByRole('tab', { name: 'Routes' }));
    expect(screen.getByText(/Choose a home first/)).toBeInTheDocument();
  });
});

describe('QuestWindow: the scope switch', () => {
  it('has no scope switch on the Run and Stats tabs', () => {
    mount();
    expect(screen.queryByLabelText('Editing scope')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    expect(screen.queryByLabelText('Editing scope')).toBeNull();
  });

  it('edits the character by default and my defaults when switched', () => {
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Shopping' }));
    const scope = screen.getByLabelText('Editing scope');
    expect(scope).toHaveValue('character');

    fireEvent.change(screen.getByLabelText('Gem pouch'), { target: { value: 'own' } });
    expect(JSON.parse(localStorage.getItem(`${CHARACTER_LAYER_PREFIX}${CONN}::tester`) ?? 'null')).toEqual({
      gemPouch: 'own',
    });
    expect(localStorage.getItem(USER_LAYER_KEY)).toBeNull();

    fireEvent.change(scope, { target: { value: 'user' } });
    fireEvent.change(screen.getByLabelText('Gem pouch'), { target: { value: 'shared' } });
    expect(JSON.parse(localStorage.getItem(USER_LAYER_KEY) ?? 'null')).toEqual({ gemPouch: 'shared' });
    expect(screen.getByText(/Tester keeps its own value/)).toBeInTheDocument();
  });

  it('can edit only my defaults with no character in the game, and follows a change of character', () => {
    mockKey = null;
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Shopping' }));
    expect(screen.getByLabelText('Editing scope')).toHaveValue('user');
    expect(screen.queryByRole('option', { name: 'Tester' })).toBeNull();

    setCharacter(`${CONN}::tester`);
    expect(screen.getByRole('option', { name: 'Tester' })).toBeInTheDocument();
  });

  it('does not offer a character of another connection', () => {
    mockKey = 'other::stranger';
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Shopping' }));
    expect(screen.getByLabelText('Editing scope')).toHaveValue('user');
    expect(screen.queryByRole('option', { name: 'Tester' })).toBeNull();
  });
});

describe('QuestWindow: the Run tab', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date('2026-12-25T12:00:00Z')));
  afterEach(() => jest.useRealTimers());

  it('counts down to the next quest and ends at zero without sending anything', () => {
    const controller = fakeController();
    mount(
      { running: true, active: true, nextQuestAt: Date.now() + 3000, item: 'a lamp', area: 'Old Mine' },
      controller,
    );
    expect(screen.getByText(/3 s \(waiting on the cooldown\)/)).toBeInTheDocument();
    expect(screen.getByText('a lamp in Old Mine')).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(screen.getByText('now')).toBeInTheDocument();
    expect(controller.start).not.toHaveBeenCalled();
    expect(controller.stop).not.toHaveBeenCalled();
  });

  it('says unknown when the game has not said when the next quest is', () => {
    mount({ running: true, active: true, nextQuestAt: null });
    expect(screen.getByText('unknown')).toBeInTheDocument();
  });

  it('shows the session counters and the age of the gold figure', () => {
    mount({ sessionQuests: 4, sessionQp: 1234, sessionGold: 5000, gold: 900, goldAt: Date.now() - 40_000 });
    const session = screen.getByLabelText('Session');
    expect(session).toHaveTextContent('Quests4');
    expect(session).toHaveTextContent('Quest points1,234');
    expect(session).toHaveTextContent('900 (as of 40 s ago)');
  });

  it('stops the clock when the window closes', () => {
    const { unmount } = mount();
    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('QuestWindow: the Stats tab', () => {
  const totals = {
    questCount: 12,
    totalQp: 3000,
    totalGold: 90000,
    totalQuestMs: 3_600_000,
    sessionCount: 2,
    firstQuestAt: 1,
    totalCycleMs: 0,
    cycleQp: 0,
  };

  it('shows the saved totals and the areas', async () => {
    stats.loadAllTime.mockResolvedValue(totals);
    stats.loadAllAreaStats.mockResolvedValue([
      { name: 'Old Mine', questCount: 5, totalQp: 500, totalGold: 1, totalQuestMs: 1, lastSeenAt: 1 },
    ]);
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    expect(await screen.findByLabelText('All time')).toHaveTextContent('Quests12');
    expect(screen.getByLabelText('By area')).toHaveTextContent('Old Mine5 quests, 500 QP');
  });

  it('says so when nothing is saved', async () => {
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    expect(await screen.findByText('No quests are saved yet.')).toBeInTheDocument();
  });

  it('says so when the saved records cannot be read', async () => {
    stats.loadAllTime.mockRejectedValue(new Error('blocked'));
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    expect(await screen.findByText(/could not be read/)).toBeInTheDocument();
  });

  it('resets only after the question is answered yes', async () => {
    stats.loadAllTime.mockResolvedValue(totals);
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reset statistics…' }));
    expect(stats.resetStats).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Keep them' }));
    expect(stats.resetStats).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reset statistics…' }));
    stats.loadAllTime.mockResolvedValue({ ...totals, questCount: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Yes, clear them' }));
    await waitFor(() => expect(stats.resetStats).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('No quests are saved yet.')).toBeInTheDocument();
  });

  it('says so when the reset fails', async () => {
    stats.loadAllTime.mockResolvedValue(totals);
    stats.resetStats.mockRejectedValue(new Error('blocked'));
    mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Stats' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reset statistics…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, clear them' }));
    expect(await screen.findByText(/could not be read/)).toBeInTheDocument();
  });
});
