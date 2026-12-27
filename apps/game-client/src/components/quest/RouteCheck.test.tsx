import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import type { RouteEdge, RouteExpansion } from '@shatteredarchive/shattered-maps-core';
import { HOME_PATHS } from '../../features/questing/questHomes';
import { RouteCheck, type RouteCheckProps } from './RouteCheck';

const exit = (dir: RouteEdge['dir'], to: string): RouteEdge => ({ to, dir, kind: 'exit' });

/** A graph in which every room has an exit in every direction, leading to a fresh room named after the path so far. */
const openWorld = (): ReturnType<RouteCheckProps['openGraph']> =>
  Promise.resolve({
    expand: async (id: string): Promise<RouteExpansion> => ({
      ok: true,
      node: {
        id,
        areaId: 'a',
        edges: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'U', 'D'].map((d) =>
          exit(d as RouteEdge['dir'], `${id}.${d}`),
        ),
      },
    }),
    titleOf: (id: string) => `Room ${id.length}`,
  });

function mount(overrides: Partial<RouteCheckProps> = {}) {
  const props: RouteCheckProps = {
    home: 'shadow',
    routeOverrides: () => '{}',
    recallRoomId: () => 'r',
    openGraph: openWorld,
    ...overrides,
  };
  return { props, ...render(<RouteCheck {...props} />) };
}

describe('RouteCheck: with a recall room and a map', () => {
  it('follows the task master walk and says every link is confirmed, listing the rooms by title', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    const result = await screen.findByLabelText('Check result');
    expect(result).toHaveTextContent('Recall room to the task master');
    expect(result).toHaveTextContent('every link confirmed');
    const first = HOME_PATHS.shadow.quest_master[0];
    expect(result.querySelector('li')).toHaveTextContent(`${first} → Room`);
  });

  it('checks the gem store walk as the task master walk then the store walk', async () => {
    mount();
    fireEvent.change(screen.getByLabelText('Walk to check'), { target: { value: 'gem_merchant' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    const result = await screen.findByLabelText('Check result');
    const wanted = HOME_PATHS.shadow.quest_master.length + HOME_PATHS.shadow.gem_merchant.length;
    expect(result.querySelectorAll('li')).toHaveLength(wanted);
  });

  it('follows the walk the bot will send: a saved override replaces the default', async () => {
    mount({ routeOverrides: () => JSON.stringify({ 'shadow:quest_master': ['n', 'n'] }) });
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    const result = await screen.findByLabelText('Check result');
    expect(result.querySelectorAll('li')).toHaveLength(2);
  });

  it('shows the first break and marks the step', async () => {
    mount({
      openGraph: async () => ({
        expand: async (id: string): Promise<RouteExpansion> => ({ ok: true, node: { id, areaId: 'a', edges: [] } }),
      }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    const result = await screen.findByLabelText('Check result');
    expect(result).toHaveTextContent('Stops at step 1');
    expect(result).toHaveTextContent('the map cannot follow this step');
  });

  it('marks a skipped step and an unconfirmed link', async () => {
    mount({
      routeOverrides: () => JSON.stringify({ 'shadow:quest_master': ['c fly', 's'] }),
      openGraph: async () => ({
        expand: async (id: string): Promise<RouteExpansion> => ({
          ok: true,
          node: { id, areaId: 'a', edges: [{ to: 'b', dir: 'S', kind: 'exit', state: 'candidate' }] },
        }),
      }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    const result = await screen.findByLabelText('Check result');
    expect(result).toHaveTextContent('c fly (not a move)');
    expect(result).toHaveTextContent('→ a room (link not confirmed)');
  });
});

describe('RouteCheck: when it cannot check', () => {
  it('says to choose a home when none is known', () => {
    mount({ home: null });
    expect(screen.getByText(/Choose a home first/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check on map' })).toBeNull();
  });

  it('says how to learn the recall room when it is not known, and reads no map', async () => {
    const openGraph = jest.fn(openWorld);
    mount({ recallRoomId: () => null, openGraph });
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    expect(await screen.findByText(/recall room is not known yet/)).toBeInTheDocument();
    expect(openGraph).not.toHaveBeenCalled();
  });

  it('says so when the map index cannot be read', async () => {
    mount({ openGraph: async () => null });
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    expect(await screen.findByText(/map could not be read/)).toBeInTheDocument();
  });

  it('says so when reading the map fails', async () => {
    mount({
      openGraph: async () => {
        throw new Error('offline');
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    expect(await screen.findByText(/map could not be read/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check on map' })).toBeEnabled();
  });

  it('checks only the way to the task master for a home that has no gem store', async () => {
    mount({ home: 'wargar' });
    fireEvent.change(screen.getByLabelText('Walk to check'), { target: { value: 'gem_merchant' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    const result = await screen.findByLabelText('Check result');
    expect(result.querySelectorAll('li')).toHaveLength(HOME_PATHS.wargar.quest_master.length);
  });

  it('says so when an override empties the walk', async () => {
    mount({ routeOverrides: () => JSON.stringify({ 'shadow:to_resting_room': [] }) });
    fireEvent.change(screen.getByLabelText('Walk to check'), { target: { value: 'to_resting_room' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    expect(await screen.findByText(/has no steps for this walk/)).toBeInTheDocument();
  });

  it('disables the button while checking', async () => {
    let release: (graph: null) => void = () => undefined;
    mount({ openGraph: () => new Promise((resolve) => (release = resolve)) });
    fireEvent.click(screen.getByRole('button', { name: 'Check on map' }));
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
    release(null);
    expect(await screen.findByText(/map could not be read/)).toBeInTheDocument();
  });
});
