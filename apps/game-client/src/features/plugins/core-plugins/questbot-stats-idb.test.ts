import { installFakeIndexedDb, type FakeIndexedDbController } from '../../../testing/fakeIndexedDb';
import { incrementSessionCount, loadAllTime, recordQuestCompletion, type SessionRecord } from './questbot-stats-idb';

let fake: FakeIndexedDbController;

beforeEach(() => {
  fake = installFakeIndexedDb();
});

afterEach(() => {
  fake.uninstall();
});

const session = (patch: Partial<SessionRecord> = {}): SessionRecord => ({
  startedAt: 1000,
  endedAt: 0,
  questCount: 1,
  totalQp: 100,
  totalGold: 10,
  totalQuestMs: 60_000,
  ...patch,
});

describe('the all-time quest figures', () => {
  it('start at zero, with no run time kept', async () => {
    expect(await loadAllTime()).toEqual({
      questCount: 0,
      totalQp: 0,
      totalGold: 0,
      totalQuestMs: 0,
      sessionCount: 0,
      firstQuestAt: 0,
      totalCycleMs: 0,
      cycleQp: 0,
    });
  });

  it('add the run time and the quest points of each reward that carries a run time, and leave out one that does not', async () => {
    await recordQuestCompletion({
      session: session(),
      qp: 100,
      gold: 10,
      durationMs: 60_000,
      cycleMs: 600_000,
      areaName: 'Old Mine',
    });
    await recordQuestCompletion({
      session: session(),
      qp: 50,
      gold: 5,
      durationMs: 30_000,
      cycleMs: 300_000,
      areaName: null,
    });
    await recordQuestCompletion({ session: session(), qp: 70, gold: 7, durationMs: 30_000, areaName: null });
    await recordQuestCompletion({
      session: session(),
      qp: 20,
      gold: 2,
      durationMs: 30_000,
      cycleMs: 0,
      areaName: null,
    });
    const all = await loadAllTime();
    expect(all.questCount).toBe(4);
    expect(all.totalQp).toBe(240);
    expect(all.totalCycleMs).toBe(900_000);
    expect(all.cycleQp).toBe(150);
  });

  it('count a session without losing the run time kept so far', async () => {
    await recordQuestCompletion({
      session: session(),
      qp: 100,
      gold: 10,
      durationMs: 60_000,
      cycleMs: 600_000,
      areaName: null,
    });
    await incrementSessionCount();
    const all = await loadAllTime();
    expect(all.sessionCount).toBe(1);
    expect(all.totalCycleMs).toBe(600_000);
  });

  it('read a record saved before the run time was kept as having none', async () => {
    await recordQuestCompletion({ session: session(), qp: 100, gold: 10, durationMs: 60_000, areaName: null });
    const all = await loadAllTime();
    expect(all.totalCycleMs).toBe(0);
    expect(all.cycleQp).toBe(0);
    expect(all.totalQp).toBe(100);
  });
});
