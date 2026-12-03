// The Autopilot hook registers the engine with the emergency stop, names it only when it ended something, and drops the
// registration when it unmounts.
import { act, renderHook } from '@testing-library/react';
import { AutoLevelingEngine } from '../features/autoleveling/autoleveling-engine';
import { engageEmergencyStop, resetEmergencyStopForTests } from '../features/emergencyStop/emergencyStop';
import { useAutoLeveling } from './useAutoLeveling';

// both read import.meta, which the jest transform does not support
jest.mock('../features/autoleveling/autoleveling-debug', () => ({ isAutoLevelingDebugEnabled: () => false }));
jest.mock('../features/autoleveling/autoleveling-storage', () => ({
  loadAutoLevelConfig: (_id: string, fallback: unknown) => fallback,
  saveAutoLevelConfig: jest.fn(),
  resetAutoLevelConfig: jest.fn(),
}));

let stopEngine: jest.SpyInstance;

beforeEach(() => {
  resetEmergencyStopForTests();
  stopEngine = jest.spyOn(AutoLevelingEngine.prototype, 'emergencyStop');
});
afterEach(() => stopEngine.mockRestore());

it('names Autopilot when the engine ended a run, and sets the run state idle', () => {
  stopEngine.mockReturnValue(true);
  const hook = renderHook(() => useAutoLeveling('dsl-mud', true));

  let names: string[] = [];
  act(() => {
    names = engageEmergencyStop();
  });

  expect(names).toEqual(['Autopilot']);
  expect(hook.result.current.runState).toEqual({ status: 'idle' });
  hook.unmount();
});

it('names nothing when there was nothing to end, and is unregistered after unmount', () => {
  stopEngine.mockReturnValue(false);
  const hook = renderHook(() => useAutoLeveling('dsl-mud', true));

  act(() => {
    expect(engageEmergencyStop()).toEqual([]);
  });
  expect(stopEngine).toHaveBeenCalledTimes(1);

  hook.unmount();
  engageEmergencyStop();
  expect(stopEngine).toHaveBeenCalledTimes(1);
});
