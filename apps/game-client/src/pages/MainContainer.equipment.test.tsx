/**
 * Which equipment record the page records into and shows: the character's, or the server's when the game has not said who
 * is playing.
 */
import { mockEquipmentKeys, mockMain, resetMainContainerHarness } from '../testing/mainContainerHarness';
import { act, render } from '@testing-library/react';
import { DispatchEvent } from '../features/event-emitter/event-dispatcher';
import { __resetForTests } from '../features/character/characterStore';
import * as equipmentStore from '../features/equipment/equipment-store';
import MainContainer from './MainContainer';

const mockModalKeys: string[] = [];
jest.mock('../components/EquipmentModal', () => ({
  __esModule: true,
  default: ({ connectionId }: { connectionId: string }) => {
    mockModalKeys.push(connectionId);
    return null;
  },
}));

const last = (keys: string[]) => keys[keys.length - 1];
const keys = () => [last(mockEquipmentKeys.capture), last(mockEquipmentKeys.deltas), last(mockModalKeys)];

const event = (name: string, payload: object) =>
  act(async () => {
    DispatchEvent(name, payload);
  });

let adopt: jest.SpyInstance;

beforeEach(() => {
  resetMainContainerHarness();
  __resetForTests();
  mockModalKeys.length = 0;
  mockMain.isEquipmentModalOpen = true;
  adopt = jest.spyOn(equipmentStore, 'adoptEquipmentRecord').mockResolvedValue();
});

afterEach(() => {
  __resetForTests();
  jest.restoreAllMocks();
});

describe('equipment per character', () => {
  it('uses the server record while no character is known', () => {
    render(<MainContainer />);

    expect(keys()).toEqual(['dsl-mud', 'dsl-mud', 'dsl-mud']);
    expect(adopt).not.toHaveBeenCalled();
  });

  it('uses the character once it logs in, and offers it the old record', async () => {
    render(<MainContainer />);
    await event('game:character-login', { name: 'Testchar' });

    expect(keys()).toEqual(['dsl-mud::testchar', 'dsl-mud::testchar', 'dsl-mud::testchar']);
    expect(adopt).toHaveBeenCalledWith('dsl-mud', 'dsl-mud::testchar');
  });

  it('after the character leaves, records into the server record but still shows the character', async () => {
    render(<MainContainer />);
    await event('game:character-login', { name: 'Testchar' });
    await event('game:remote-server:close', {});

    expect(keys()).toEqual(['dsl-mud', 'dsl-mud', 'dsl-mud::testchar']);
  });

  it('does not show the last character of another server', async () => {
    render(<MainContainer />);
    await event('game:remote-server:open', { host: 'mud.example', port: 1234 });
    await event('game:character-login', { name: 'Testchar' });
    await event('game:remote-server:close', {});

    expect(last(mockModalKeys)).toBe('dsl-mud');
  });
});
