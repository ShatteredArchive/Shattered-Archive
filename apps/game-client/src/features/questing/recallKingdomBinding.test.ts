import { createMapRecallKingdom } from './recallKingdomBinding';

const recallRoomId = jest.fn<string | null, []>();
const getRoomArea = jest.fn();
const loadAreaMeta = jest.fn();

jest.mock('../worldmap/useWorldMap', () => ({
  sharedRecallTracker: () => ({ recallRoomId }),
  sharedWorldMapApi: () => ({ getRoomArea }),
}));
jest.mock('../worldmap/route/areaMeta', () => ({ loadAreaMeta: (...args: unknown[]) => loadAreaMeta(...args) }));

const ready = (kingdoms: { mapAreaId: string; name: string }[]) => ({ status: 'ready', meta: { kingdoms } });

beforeEach(() => {
  recallRoomId.mockReset().mockReturnValue('room-1');
  getRoomArea
    .mockReset()
    .mockResolvedValue({ ok: true, value: { roomId: 'room-1', areaId: 'area-1', areaName: 'Somewhere' } });
  loadAreaMeta.mockReset().mockResolvedValue(ready([{ mapAreaId: 'area-1', name: 'Invented Kingdom' }]));
});

describe('the map-backed recall kingdom', () => {
  it('names the kingdom of the area the recall room is in', async () => {
    const found = createMapRecallKingdom();
    await found.refresh();
    expect(found.name()).toBe('Invented Kingdom');
    expect(getRoomArea).toHaveBeenCalledWith('room-1', expect.anything());
  });

  it('an area that is not a kingdom gives nothing', async () => {
    loadAreaMeta.mockResolvedValue(ready([{ mapAreaId: 'other', name: 'Other Kingdom' }]));
    const found = createMapRecallKingdom();
    await found.refresh();
    expect(found.name()).toBeNull();
  });

  it('a room the map does not have (404) and a world without kingdom facts give nothing, and are not retried at once', async () => {
    getRoomArea.mockResolvedValue({ ok: false, error: { kind: 'http', status: 404, message: 'no' } });
    const gone = createMapRecallKingdom();
    await gone.refresh();
    await gone.refresh();
    expect(gone.name()).toBeNull();
    expect(getRoomArea).toHaveBeenCalledTimes(1);

    getRoomArea.mockClear();
    getRoomArea.mockResolvedValue({ ok: true, value: { roomId: 'room-1', areaId: 'area-1', areaName: 'x' } });
    loadAreaMeta.mockResolvedValue({ status: 'unavailable', reason: 'no-agent-api' });
    const bare = createMapRecallKingdom();
    await bare.refresh();
    expect(bare.name()).toBeNull();
  });

  it('a site that cannot be reached is retried later, not remembered as "no kingdom"', async () => {
    getRoomArea.mockResolvedValueOnce({ ok: false, error: { kind: 'offline' } });
    const found = createMapRecallKingdom();
    await found.refresh();
    expect(found.name()).toBeNull();

    getRoomArea.mockClear();
    loadAreaMeta.mockResolvedValueOnce({ status: 'error', error: { kind: 'offline' } });
    const second = createMapRecallKingdom();
    await second.refresh();
    expect(second.name()).toBeNull();
    expect(getRoomArea).toHaveBeenCalledTimes(1);
  });

  it('with no sure recall room nothing is asked', async () => {
    recallRoomId.mockReturnValue(null);
    const found = createMapRecallKingdom();
    await found.refresh();
    expect(getRoomArea).not.toHaveBeenCalled();
  });
});
