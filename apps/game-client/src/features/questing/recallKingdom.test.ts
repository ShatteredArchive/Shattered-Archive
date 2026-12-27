import { createRecallKingdom, RECALL_RETRY_MS, setSharedRecallKingdom, sharedRecallKingdomName } from './recallKingdom';

function setup(over: Partial<Parameters<typeof createRecallKingdom>[0]> = {}) {
  let room: string | null = 'room-1';
  let clock = 1_000;
  const areaOfRoom = jest.fn(async (id: string) => (id === 'room-lost' ? null : `area-of-${id}`));
  const kingdomName = jest.fn(async (areaId: string) => (areaId === 'area-of-room-1' ? 'Invented Kingdom' : null));
  const kingdom = createRecallKingdom({
    recallRoomId: () => room,
    areaOfRoom,
    kingdomName,
    now: () => clock,
    ...over,
  });
  return {
    kingdom,
    areaOfRoom,
    kingdomName,
    setRoom: (id: string | null) => (room = id),
    advance: (ms: number) => (clock += ms),
  };
}

describe('recall kingdom', () => {
  it('names the kingdom around the recall room once the map has said so', async () => {
    const t = setup();
    expect(t.kingdom.name()).toBeNull();
    await t.kingdom.refresh();
    expect(t.kingdom.name()).toBe('Invented Kingdom');
  });

  it('asks the map once per recall room, and again when the room changes', async () => {
    const t = setup();
    await t.kingdom.refresh();
    await t.kingdom.refresh();
    expect(t.areaOfRoom).toHaveBeenCalledTimes(1);
    t.setRoom('room-2');
    await t.kingdom.refresh();
    expect(t.areaOfRoom).toHaveBeenCalledTimes(2);
    expect(t.kingdom.name()).toBeNull(); // room-2 is in an area that is no kingdom
  });

  it('an area that is no kingdom, a room the map does not have, and no sure recall room all give nothing (E49)', async () => {
    const t = setup();
    t.setRoom('room-lost');
    await t.kingdom.refresh();
    expect(t.kingdom.name()).toBeNull();
    expect(t.kingdomName).not.toHaveBeenCalled();

    t.setRoom('room-1');
    await t.kingdom.refresh();
    expect(t.kingdom.name()).toBe('Invented Kingdom');
    t.setRoom(null);
    await t.kingdom.refresh();
    expect(t.kingdom.name()).toBeNull();
  });

  it('a failed look is not repeated for a minute, then tried again, and never throws', async () => {
    const t = setup();
    t.areaOfRoom.mockRejectedValueOnce(new Error('offline'));
    await expect(t.kingdom.refresh()).resolves.toBeUndefined();
    expect(t.kingdom.name()).toBeNull();
    await t.kingdom.refresh();
    expect(t.areaOfRoom).toHaveBeenCalledTimes(1);
    t.advance(RECALL_RETRY_MS + 1);
    await t.kingdom.refresh();
    expect(t.areaOfRoom).toHaveBeenCalledTimes(2);
    expect(t.kingdom.name()).toBe('Invented Kingdom');
  });

  it('a look already under way for the same room is not started twice', async () => {
    const t = setup();
    await Promise.all([t.kingdom.refresh(), t.kingdom.refresh()]);
    expect(t.areaOfRoom).toHaveBeenCalledTimes(1);
  });

  it('an answer that comes back after a clear, or for an older room, is dropped', async () => {
    let release: (v: string) => void = () => {};
    const slow = new Promise<string>((resolve) => (release = resolve));
    const t = setup({ areaOfRoom: jest.fn(() => slow) });
    const pending = t.kingdom.refresh();
    t.kingdom.clear();
    release('area-of-room-1');
    await pending;
    expect(t.kingdom.name()).toBeNull();
  });

  it('a failure that comes back after a clear is not remembered against the room', async () => {
    let fail: (e: Error) => void = () => {};
    const slow = new Promise<string>((_, reject) => (fail = reject));
    const t = setup({ areaOfRoom: jest.fn(() => slow) });
    const pending = t.kingdom.refresh();
    t.kingdom.clear();
    fail(new Error('offline'));
    await pending;
    t.advance(1);
    const again = jest.fn(async () => 'area-of-room-1');
    const second = setup({ areaOfRoom: again });
    await second.kingdom.refresh();
    expect(second.kingdom.name()).toBe('Invented Kingdom');
    expect(t.kingdom.name()).toBeNull();
  });

  it('the shared instance answers nothing until one is set, and then what it knows', async () => {
    expect(sharedRecallKingdomName()).toBeNull();
    const t = setup();
    await t.kingdom.refresh();
    setSharedRecallKingdom(t.kingdom);
    expect(sharedRecallKingdomName()).toBe('Invented Kingdom');
    setSharedRecallKingdom(null);
    expect(sharedRecallKingdomName()).toBeNull();
  });
});
