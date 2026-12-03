// The map's room description popup. The real colour converter is used: what it escapes is part of what is tested.
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ApiResult, RoomLook, WorldMapApi } from '../features/worldmap/api';
import MapRoomModal from './MapRoomModal';

const E = '\u001b';
const ok = (value: RoomLook): ApiResult<RoomLook> => ({ ok: true, value });
const settle = () => act(async () => undefined);
const apiOf = (getLook: WorldMapApi['getLook']) => ({ getLook: jest.fn(getLook) }) as unknown as WorldMapApi & { getLook: jest.Mock };
const dialog = () => screen.getByRole('dialog', { name: 'Room description' });
const open = (api: WorldMapApi, onClose = jest.fn()) => render(<MapRoomModal api={api} roomId="r1" title="Gate" onClose={onClose} />);

describe('MapRoomModal', () => {
  it('shows recorded text in its colours, single-spaced, outside the element it was rendered from', async () => {
    const api = apiOf(async () =>
      ok({
        roomId: 'r1',
        title: 'Gate',
        rawTitle: `${E}[0;36mThe Black Gate${E}[0m\n`,
        rawDescription: 'A tall gate\n\nof iron.\n\n',
        exitsLine: `[Exits:${E}[0;32m south ${E}[0m]\n`,
        source: 'observed',
      }),
    );
    const view = open(api);
    expect(screen.getByText('Loading the description…')).toBeInTheDocument();
    await settle();
    expect(view.container).toBeEmptyDOMElement();
    expect(screen.getByText('The Black Gate').style.color).not.toBe('');
    expect(dialog().innerHTML).toContain('A tall gate<br/>of iron.'.replace('<br/>', '<br>'));
    expect(dialog()).toHaveTextContent('[Exits: south ]');
    expect(dialog()).not.toHaveTextContent('Plain text from the map');
    expect(api.getLook).toHaveBeenCalledWith('r1', expect.anything());
  });

  it('keeps markup in a description as text', async () => {
    const hostile = '<img src=x onerror="window.pwned=1"><script>window.pwned=1</script> & done';
    open(apiOf(async () => ok({ roomId: 'r1', title: '<b>Gate</b>', rawDescription: hostile, source: 'map' })));
    await settle();
    expect(dialog().querySelector('img, script, b')).toBeNull();
    expect(dialog()).toHaveTextContent(hostile);
    expect(dialog()).toHaveTextContent('<b>Gate</b>');
    expect(dialog()).toHaveTextContent('Plain text from the map');
  });

  it('says when no description is known, and what a room of the player’s own is', async () => {
    open(apiOf(async () => ok({ roomId: 'r1', title: 'My Den', source: 'mine' })));
    await settle();
    expect(dialog()).toHaveTextContent('My Den');
    expect(dialog()).toHaveTextContent('No description is known for this room.');
    expect(dialog()).toHaveTextContent('A room you added');
  });

  it.each([
    [{ kind: 'offline' } as const, 'The map is offline.'],
    [{ kind: 'http', status: 404, message: 'x' } as const, 'The description could not be loaded.'],
  ])('says so when the text cannot be had (%o)', async (error, message) => {
    open(apiOf(async () => ({ ok: false, error })));
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent(message);
  });

  it('closes from its button, which has the focus, and with Escape', async () => {
    const onClose = jest.fn();
    open(apiOf(async () => ok({ roomId: 'r1', title: 'Gate', source: 'map' })), onClose);
    await settle();
    const close = screen.getByRole('button', { name: 'Close the description' });
    expect(close).toHaveFocus();
    fireEvent.click(close);
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('drops an answer for a room it no longer shows', async () => {
    const answers = new Map<string, (r: ApiResult<RoomLook>) => void>();
    const api = apiOf((id) => new Promise((resolve) => answers.set(id, resolve)));
    const view = open(api);
    view.rerender(<MapRoomModal api={api} roomId="r2" title="Yard" onClose={jest.fn()} />);
    await act(async () => answers.get('r1')!(ok({ roomId: 'r1', title: 'Old answer', source: 'map' })));
    expect(dialog()).not.toHaveTextContent('Old answer');
    expect(screen.getByText('Loading the description…')).toBeInTheDocument();
    await act(async () => answers.get('r2')!(ok({ roomId: 'r2', title: 'Yard', source: 'map' })));
    expect(dialog()).toHaveTextContent('Yard');
    view.unmount();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
