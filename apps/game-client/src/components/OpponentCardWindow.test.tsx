import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { lifeRange } from '../features/opponentCard/format';
import OpponentCardWindow, { POLL_MS } from './OpponentCardWindow';
import type { OpponentCardApi } from '../features/opponentCard/api';
import type { OpponentCard, ScanStatus } from '../features/opponentCard/types';

const card: OpponentCard = { name: 'Vorn', low: 1800, high: 2100, fights: 4, used: 4, flagged: [], fewFights: false, base: null, absorbed: { typical: 2600, most: 4000 }, updatedAt: 'now' };
const idle: ScanStatus = { state: 'idle', done: 0, total: 0 };
const running: ScanStatus = { state: 'running', done: 3, total: 10 };

const fakeApi = (over: Partial<Record<keyof OpponentCardApi, jest.Mock>> = {}) => ({
  lookup: jest.fn(async () => card),
  names: jest.fn(async () => ['Vorn']),
  startScan: jest.fn(async () => running),
  scanStatus: jest.fn(async () => idle),
  ...over,
});

const settle = async () => act(async () => { await Promise.resolve(); });

async function open(api = fakeApi(), onClose = jest.fn()) {
  const view = render(
    <>
      <input id="game-command-input" aria-label="Command" />
      <OpponentCardWindow isOpen onClose={onClose} api={api as unknown as OpponentCardApi} />
    </>,
  );
  await settle();
  return { api, onClose, view };
}

async function lookUp(name: string) {
  fireEvent.change(screen.getByLabelText('Character name'), { target: { value: name } });
  fireEvent.click(screen.getByText('Look up'));
  await settle();
}

afterEach(() => jest.useRealTimers());

describe('lifeRange', () => {
  it('words each kind of bound', () => {
    expect(lifeRange(1800, 2100)).toBe('about 1800 to 2100');
    expect(lifeRange(1800, 1800)).toBe('about 1800');
    expect(lifeRange(1800, null)).toBe('at least 1800');
  });
});

describe('OpponentCardWindow', () => {
  it('draws nothing while closed and asks nothing', () => {
    const api = fakeApi();
    render(<OpponentCardWindow isOpen={false} onClose={jest.fn()} api={api as unknown as OpponentCardApi} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.scanStatus).not.toHaveBeenCalled();
  });

  it('opens empty with the name field focused', async () => {
    await open();
    expect(screen.getByLabelText('Character name')).toHaveFocus();
    expect(screen.getByText(/Type a name/)).toBeInTheDocument();
    expect(screen.getByText('Look up')).toBeDisabled();
  });

  it('shows the card and gives the keyboard back to the game', async () => {
    const { api } = await open();
    await lookUp('  Vorn ');
    expect(api.lookup).toHaveBeenCalledWith('Vorn', expect.anything());
    expect(screen.getByRole('region', { name: 'Card' })).toHaveTextContent('about 1800 to 2100');
    expect(screen.getByText('4 defeats.')).toBeInTheDocument();
    expect(screen.getByText('With healing: 9 in 10 fights under 2600')).toBeInTheDocument();
    expect(screen.getByText('Most ever absorbed: 4000')).toBeInTheDocument();
    expect(screen.getByLabelText('Command')).toHaveFocus();
  });

  it('lists flagged fights with their reasons and says when fights are few', async () => {
    const flagged: OpponentCard = {
      ...card, fights: 1, used: 1, high: null, fewFights: true,
      flagged: [{ lo: 6000, hi: 6500, reason: 'low' }, { lo: 1900, hi: 4000, reason: 'high' }],
    };
    await open(fakeApi({ lookup: jest.fn(async () => flagged) }));
    await lookUp('Vorn');
    expect(screen.getByText('at least 1800')).toBeInTheDocument();
    expect(screen.getByText('1 defeat.')).toBeInTheDocument();
    expect(screen.getByText(/Too few fights/)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'about 6000 to 6500 (took far more damage than usual)',
      'about 1900 to 4000 (upper end far above usual)',
    ]);
  });

  it.each([
    [{ low: 1600, likely: 1850, high: 2200, readings: 12 }, '1600 to 2200', '4 defeats, 12 condition readings.'],
    [{ low: 1800, likely: 1800, high: 1800, readings: 1 }, '1800', '4 defeats, 1 condition reading.'],
  ])('leads with the base HP and band when condition changes were seen', async (base, band, footer) => {
    await open(fakeApi({ lookup: jest.fn(async () => ({ ...card, base })) }));
    await lookUp('Vorn');
    const shown = screen.getByRole('region', { name: 'Card' });
    expect(shown).toHaveTextContent(`Likely base HP: ${base.likely}Likely band: ${band}Damage to defeat, healing included: about 1800 to 2100With healing`);
    expect(shown).toHaveTextContent(footer);
    expect(shown).not.toHaveTextContent('whole fights');
  });

  it('shows a card for someone never seen defeated, without the defeat figure', async () => {
    const seen: OpponentCard = {
      ...card, low: null, high: null, fights: 0, used: 0,
      base: { low: 1600, likely: 1850, high: 2200, readings: 3 }, absorbed: { typical: null, most: 900 },
    };
    await open(fakeApi({ lookup: jest.fn(async () => seen) }));
    await lookUp('Vorn');
    const shown = screen.getByRole('region', { name: 'Card' });
    expect(shown).toHaveTextContent('Likely base HP: 1850');
    expect(shown).toHaveTextContent('Most ever absorbed: 900');
    expect(shown).toHaveTextContent('Never seen defeated, 3 condition readings.');
    expect(shown).not.toHaveTextContent('With healing');
  });

  it('says when there is no record', async () => {
    await open(fakeApi({ lookup: jest.fn(async () => null) }));
    await lookUp('Nobody');
    expect(screen.getByText('No record of Nobody.')).toBeInTheDocument();
  });

  it('refuses a name that is not one word without asking the service', async () => {
    const { api } = await open();
    await lookUp('two words');
    expect(screen.getByText(/Type one character name/)).toBeInTheDocument();
    expect(api.lookup).not.toHaveBeenCalled();
  });

  it('says when the service does not answer', async () => {
    await open(fakeApi({ lookup: jest.fn(async () => Promise.reject(new Error('down'))) }));
    await lookUp('Vorn');
    expect(screen.getByText(/did not answer/)).toBeInTheDocument();
  });

  it('keeps only the answer to the latest lookup', async () => {
    let first: (value: OpponentCard) => void = () => undefined;
    const lookup = jest.fn()
      .mockImplementationOnce(() => new Promise<OpponentCard>((resolve) => { first = resolve; }))
      .mockImplementationOnce(async () => null);
    await open(fakeApi({ lookup }));
    fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Vorn' } });
    const form = screen.getByLabelText('Character name').closest('form')!;
    fireEvent.submit(form);
    fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Nobody' } });
    fireEvent.submit(form);
    await settle();
    first(card);
    await settle();
    expect(screen.getByText('No record of Nobody.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Card' })).toBeNull();
  });

  it('follows a rescan until it is done', async () => {
    jest.useFakeTimers();
    const scanStatus = jest.fn().mockResolvedValueOnce(idle).mockResolvedValue({ state: 'done', done: 10, total: 10 });
    await open(fakeApi({ scanStatus }));
    fireEvent.click(screen.getByText('Rescan logs'));
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent('Reading logs: 3 of 10');
    expect(screen.getByText('Rescan logs')).toBeDisabled();
    await act(async () => { await jest.advanceTimersByTimeAsync(POLL_MS); });
    expect(screen.getByRole('status')).toHaveTextContent('Logs read: 10.');
    await act(async () => { await jest.advanceTimersByTimeAsync(POLL_MS * 3); });
    expect(scanStatus).toHaveBeenCalledTimes(2);
  });

  it('says when a scan failed', async () => {
    await open(fakeApi({ scanStatus: jest.fn(async () => ({ state: 'failed', done: 0, total: 0 }) as ScanStatus) }));
    expect(screen.getByRole('status')).toHaveTextContent('The scan failed');
  });

  it.each([
    ['starting it', { startScan: jest.fn(async () => Promise.reject(new Error('down'))) }],
    ['following it', { scanStatus: jest.fn().mockResolvedValueOnce(idle).mockRejectedValue(new Error('down')) }],
  ])('says when the service stops answering while %s', async (_when, over) => {
    jest.useFakeTimers();
    await open(fakeApi(over));
    fireEvent.click(screen.getByText('Rescan logs'));
    await settle(); // the start is answered, and the poll is then scheduled
    await act(async () => { await jest.advanceTimersByTimeAsync(POLL_MS); });
    expect(screen.getByText(/did not answer/)).toBeInTheDocument();
    expect(screen.getByText('Rescan logs')).toBeEnabled();
  });

  it('stays quiet when the service does not answer on opening', async () => {
    await open(fakeApi({ scanStatus: jest.fn(async () => Promise.reject(new Error('down'))) }));
    expect(screen.queryByText(/did not answer/)).toBeNull();
  });

  it.each(['closed', 'unmounted'])('stops the progress poll when %s', async (how) => {
    jest.useFakeTimers();
    const api = fakeApi({ scanStatus: jest.fn(async () => running) });
    const { view } = await open(api);
    if (how === 'closed') view.rerender(<OpponentCardWindow isOpen={false} onClose={jest.fn()} api={api as unknown as OpponentCardApi} />);
    else view.unmount();
    await act(async () => { await jest.advanceTimersByTimeAsync(POLL_MS * 3); });
    expect(api.scanStatus).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the close button', () => fireEvent.click(screen.getByLabelText('Close'))],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
  ])('closes with %s and gives the keyboard back', async (_how, press) => {
    const { onClose } = await open();
    press();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Command')).toHaveFocus();
  });
});

describe('OpponentCardWindow: defaults and late failures', () => {
  it('talks to the dev service when no client is passed in', async () => {
    const original = globalThis.fetch;
    const fetcher = jest.fn(async () => ({ ok: true, status: 200, json: async () => idle }) as Response);
    globalThis.fetch = fetcher as unknown as typeof fetch;
    try {
      render(<OpponentCardWindow isOpen onClose={jest.fn()} />);
      await settle();
    } finally {
      globalThis.fetch = original;
    }
    expect(fetcher).toHaveBeenCalledWith('https://opponent-card.shatteredarchive.dev/scan', expect.anything());
  });

  it('ignores a poll that fails after the window has closed', async () => {
    jest.useFakeTimers();
    let fail: (error: Error) => void = () => undefined;
    const scanStatus = jest.fn()
      .mockResolvedValueOnce(running)
      .mockImplementation(() => new Promise<ScanStatus>((_resolve, reject) => { fail = reject; }));
    const api = fakeApi({ scanStatus });
    const { view } = await open(api);
    await act(async () => { await jest.advanceTimersByTimeAsync(POLL_MS); });
    view.rerender(<OpponentCardWindow isOpen={false} onClose={jest.fn()} api={api as unknown as OpponentCardApi} />);
    fail(new Error('aborted'));
    await settle();
    view.rerender(<OpponentCardWindow isOpen onClose={jest.fn()} api={api as unknown as OpponentCardApi} />);
    await settle();
    expect(screen.queryByText(/did not answer/)).toBeNull();
  });
});

describe('OpponentCardWindow: moving it', () => {
  // jsdom has no PointerEvent: a mouse event of the pointer type carries the same button and position
  const pointer = (target: Element | Document, type: string, x = 0, y = 0, button = 0) =>
    act(() => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button })));
  const header = () => screen.getByRole('heading', { name: 'Opponent card' }).parentElement!;
  const place = () => [screen.getByRole('dialog').style.left, screen.getByRole('dialog').style.top];

  it('follows its header, stays on the screen, and stops when the button is let go', async () => {
    await open();
    expect(place()).toEqual(['', '']);
    pointer(header(), 'pointerdown', 10, 10);
    pointer(document, 'pointermove', 210, 110);
    expect(place()).toEqual(['200px', '100px']);
    pointer(document, 'pointermove', -500, 99999);
    expect(place()).toEqual(['0px', `${window.innerHeight - 44}px`]);
    pointer(document, 'pointerup');
    pointer(document, 'pointermove', 300, 300);
    expect(place()).toEqual(['0px', `${window.innerHeight - 44}px`]);
    expect(screen.getByRole('dialog').style.transform).toBe('none');
  });

  it('does not move from the close button or with another mouse button', async () => {
    await open();
    pointer(screen.getByLabelText('Close'), 'pointerdown', 10, 10);
    pointer(document, 'pointermove', 210, 110);
    pointer(header(), 'pointerdown', 10, 10, 2);
    pointer(document, 'pointermove', 210, 110);
    expect(place()).toEqual(['', '']);
  });
});

describe('the assessment', () => {
  const theoretical = { hp: 1350, set: 25 };
  const assessment = { flag: 'red', why: 'beyond other gear', theoretical, levelPosition: 'high', peerPosition: 'mid', peers: 3, readings: 12 };
  const lines = async (over: object) => {
    await open(fakeApi({ lookup: jest.fn(async () => ({ ...card, assessment: { ...assessment, ...over } })) }));
    await lookUp('Vorn');
    return within(screen.getByRole('list', { name: 'Assessment' })).getAllByRole('listitem').map((item) => item.textContent);
  };

  it('leads with the flag and why', async () => {
    expect(await lines({})).toEqual(['Red flag: beyond other gear', 'HIGH hp for their level', 'MID hp against 3 peers', '12 readings']);
  });

  it('says what is unknown', async () => {
    expect(await lines({ flag: null, why: null, theoretical: null, levelPosition: null, peerPosition: null, peers: 1, readings: 1 })).toEqual(
      ['Flag unknown', 'UNKNOWN hp for their level', 'UNKNOWN hp against 1 peer', '1 reading', 'UNKNOWN theoretical max'],
    );
  });

  it('tells unusual from nothing unusual', async () => {
    expect((await lines({ flag: 'unusual', why: 'likely over' }))[0]).toBe('Unusual: likely over');
  });

  it('says when nothing is unusual', async () => {
    expect((await lines({ flag: 'none', why: null }))[0]).toBe('Nothing unusual');
  });
});

describe('gear and damage', () => {
  const show = async (over: object) => {
    await open(fakeApi({ lookup: jest.fn(async () => ({ ...card, ...over })) }));
    await lookUp('Vorn');
    return screen.getByRole('region', { name: 'Card' });
  };
  const kit = {
    skins: [{ color: 'red', slots: ['arms', 'head'] }],
    types: [{ group: 'slash', words: ['slash'] }, { group: 'pierce', words: ['stab', 'thrust'] }],
    others: ['kick'],
    risks: ['poison'],
    weapons: [{ name: 'a test blade', damage: ['slash'], risks: ['poison'] }, { name: 'an odd maul', damage: [], risks: [] }],
  };

  it('lists the skins, damage, effects and weapons', async () => {
    const region = await show({ kit });
    expect(region).toHaveTextContent('Seen with Red dragon skin (arms, head)');
    expect(region).toHaveTextContent('Damage types: slash, stab, thrust');
    expect(region).toHaveTextContent('Other attacks: kick');
    expect(region).toHaveTextContent('Weapon effects: poison');
    expect(region).toHaveTextContent('a test blade: slash; poison');
    expect(region).toHaveTextContent('an odd maul: damage type unknown');
  });

  it('leaves out empty lines, and says when there is no fight data', async () => {
    const region = await show({ fights: 0, low: null, high: null, kit: { skins: [], types: [], others: [], risks: [], weapons: [] } });
    expect(region).toHaveTextContent('No fight data on their HP.');
    expect(region).not.toHaveTextContent('Damage types');
    expect(region).not.toHaveTextContent('Weapons');
  });
});

describe('the theoretical max and a second window', () => {
  it('shows the theoretical max under the likely base', async () => {
    const assessment = { flag: 'none', why: null, theoretical: { hp: 1350, set: 25 }, levelPosition: null, peerPosition: null, peers: 0, readings: 3 };
    const base = { low: 1, likely: 2, high: 3, readings: 3 };
    await open(fakeApi({ lookup: jest.fn(async () => ({ ...card, base, assessment })) }));
    await lookUp('Vorn');
    expect(screen.getByRole('region', { name: 'Card' })).toHaveTextContent('Theoretical max: 1350 (+25 set), 1750 with other hp gear');
  });

  it('opens beside the first instead of on top of it', async () => {
    render(<OpponentCardWindow isOpen slot={2} onClose={jest.fn()} api={fakeApi() as unknown as OpponentCardApi} />);
    await settle();
    expect(screen.getByRole('dialog')).toHaveStyle({ left: '64px', top: '88px' });
  });
});

describe('decoys', () => {
  it.each([[20, true], [undefined, false]])('says how many tiny readings were left out (%s)', async (decoys, said) => {
    const base = { low: 1680, likely: 2493, high: 3150, readings: 15, decoys };
    await open(fakeApi({ lookup: jest.fn(async () => ({ ...card, base })) }));
    await lookUp('Vorn');
    expect(screen.queryByText('20 tiny readings left out: likely images or decoys.') !== null).toBe(said);
  });
});

describe("the offered names", () => {
  it("looks up the one that is picked", async () => {
    const api = fakeApi();
    await open(api);
    const field = screen.getByRole("combobox", { name: "Character name" });
    fireEvent.change(field, { target: { value: "Vo" } });
    await settle();
    fireEvent.mouseDown(screen.getByRole("option", { name: "Vorn" }));
    await settle();
    expect(api.lookup).toHaveBeenCalledWith("Vorn", expect.anything());
    expect((field as HTMLInputElement).value).toBe("Vorn");
  });
});

describe("who the player is", () => {
  it.each([
    [{ level: 51, race: "Sea Elf", class: "Illusionist", org: "VR" }, "Level 51 Sea Elf Illusionist, VR"],
    [{ class: "Monk" }, "Monk"],
  ])("is listed under the name", async (player, line) => {
    await open(fakeApi({ lookup: jest.fn(async () => ({ ...card, player })) }));
    const field = screen.getByRole("combobox", { name: "Character name" });
    fireEvent.change(field, { target: { value: "Vorn" } });
    fireEvent.submit(field.closest("form")!);
    await settle();
    expect(screen.getByText(line)).toBeInTheDocument();
  });
});

describe("everything card.md lists", () => {
  const show = async (over: object) => {
    await open(fakeApi({ lookup: jest.fn(async () => ({ ...card, ...over })) }));
    const field = screen.getByRole("combobox", { name: "Character name" });
    fireEvent.change(field, { target: { value: "Vorn" } });
    fireEvent.submit(field.closest("form")!);
    await settle();
    return screen.getByRole("region", { name: "Card" }).textContent!;
  };
  const base = { low: 1500, likely: 1600, high: 1700, readings: 6 };

  it("is in the window", async () => {
    const player = { sex: "female", craft: "Brewing", craftRank: "Master", status: "ally", team: "red", lastSeen: Date.UTC(2026, 0, 2), lastLogin: "1/3/2026 4:05:06 PM", source: "roster", onRoster: false };
    const text = await show({ player, base, updatedAt: "2026-01-04T00:00:00Z" });
    for (const fact of ["Sex: female", "Craft: Brewing, Master", "Status: ally", "Team: red", "Last seen: 2026-01-02", "Last login: 1/3/2026", "Not in the People export", "Not on any roster", "Damage to defeat, healing included: ", "Card built 2026-01-04"]) {
      expect(text).toContain(fact);
    }
  });

  it("leaves out what is not known", async () => {
    const text = await show({ player: { craftRank: "Master" }, low: null, high: null, base, updatedAt: "" });
    expect(text).toContain("Craft: Master");
    for (const label of ["Sex:", "Status:", "Last seen:", "Damage to defeat", "Card built"]) expect(text).not.toContain(label);
  });
});
