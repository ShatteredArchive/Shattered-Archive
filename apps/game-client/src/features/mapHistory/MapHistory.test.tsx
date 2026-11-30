// The local-only description history: its tab, what it asks the local site, and that a production-shaped build has none of it.
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { RoomLook, WorldMapApi } from '../worldmap/api';

jest.mock('../auth/siteApi', () => ({ siteApiBase: () => 'http://site.test/' }));

type Modal = typeof import('../../components/MapRoomModal').default;
const globals = globalThis as unknown as { __MAP_HISTORY_LOCAL__: boolean; fetch: unknown };

/** The popup as a build with the switch on or off sees it. */
function popup(local: boolean): Modal {
  let found!: Modal;
  const before = globals.__MAP_HISTORY_LOCAL__;
  globals.__MAP_HISTORY_LOCAL__ = local;
  jest.isolateModules(() => {
    jest.doMock('react', () => React);
    found = jest.requireActual<{ default: Modal }>('../../components/MapRoomModal').default;
  });
  globals.__MAP_HISTORY_LOCAL__ = before;
  return found;
}

const api = (source: RoomLook['source'] = 'observed') =>
  ({ getLook: jest.fn(async () => ({ ok: true, value: { roomId: 'r1', title: 'Gate', rawDescription: 'Now.', source } })) }) as unknown as WorldMapApi;
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));
};
const tab = () => screen.queryByRole('tab', { name: 'History' });
const reply = (body: unknown, ok = true) => jest.fn(async () => ({ ok, json: async () => body }));

describe('the description history', () => {
  const Local = popup(true);
  const show = async (extra: { history?: boolean; source?: RoomLook['source'] } = {}) => {
    const view = render(<Local api={api(extra.source)} roomId="r1" title="Gate" history={extra.history ?? true} onClose={() => undefined} />);
    await settle();
    return view;
  };

  it('is not in a build without the switch', async () => {
    const Production = popup(false);
    render(<Production api={api()} roomId="r1" title="Gate" history onClose={() => undefined} />);
    await settle();
    expect(screen.getByText('Now.')).toBeInTheDocument();
    expect(tab()).toBeNull();
  });

  it('is offered only for the DSL map and for rooms of the map', async () => {
    const other = await show({ history: false });
    expect(tab()).toBeNull();
    other.unmount();
    await show({ source: 'mine' });
    expect(tab()).toBeNull();
  });

  it('asks the local site when opened and shows each earlier text with when it was seen, escaped', async () => {
    globals.fetch = reply({ entries: [{ text: '<b>old</b>', first: '', last: '' }, { text: 'Newer.', first: '2026-05-01', last: '2026-05-09' }, { text: 'Once.', first: '2026-05-10', last: '2026-05-10' }] });
    await show();
    fireEvent.click(tab()!);
    await settle();
    expect(globals.fetch).toHaveBeenCalledWith('http://site.test/api/world-map/history/r1', expect.anything());
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('From the map before the logs');
    expect(dialog).toHaveTextContent('<b>old</b>');
    expect(dialog.querySelector('b')).toBeNull();
    expect(dialog).toHaveTextContent('Seen 2026-05-01 to 2026-05-09');
    expect(dialog).toHaveTextContent('Seen 2026-05-10');
    fireEvent.click(screen.getByRole('tab', { name: 'Now' }));
    expect(screen.getByText('Now.')).toBeInTheDocument();
  });

  it.each([
    ['nothing recorded', reply({ entries: [] }), 'Nothing earlier is recorded.'],
    ['a refusal', reply({}, false), 'The history could not be loaded.'],
    ['an answer without entries', reply({}), 'The history could not be loaded.'],
    ['no site', jest.fn(async () => Promise.reject(new Error('offline'))), 'The history could not be loaded.'],
  ])('says so for %s', async (_what, get, message) => {
    globals.fetch = get;
    await show();
    fireEvent.click(tab()!);
    await settle();
    expect(screen.getByRole('dialog')).toHaveTextContent(message);
  });

  it('drops an answer that arrives after it closed', async () => {
    const answers: ((v: unknown) => void)[] = [];
    const failures: ((e: unknown) => void)[] = [];
    globals.fetch = jest.fn(() => new Promise((resolve, reject) => (answers.push(resolve), failures.push(reject))));
    const view = await show();
    fireEvent.click(tab()!);
    await settle();
    fireEvent.click(screen.getByRole('tab', { name: 'Now' }));
    fireEvent.click(tab()!);
    await settle();
    view.unmount();
    await act(async () => {
      answers[0]({ ok: true, json: async () => ({ entries: [] }) });
      failures[1](new Error('late'));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
