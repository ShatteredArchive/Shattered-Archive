import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { WorldMapApi, WorldMapIndex } from '../../features/worldmap/api';
import { AreaChecklist } from './AreaChecklist';

/** The lists are pulled down from a button: open it, as the player does before picking. */
function renderOpen(ui: React.ReactElement) {
  const view = render(ui);
  fireEvent.click(screen.getByRole('button', { name: /^Pick / }));
  return view;
}

const index: WorldMapIndex = {
  available: true,
  versionId: 'v1',
  credits: [],
  continents: [
    { id: 'tropica', name: 'Tropica', areas: 1, rooms: 10 },
    { id: 'arkania', name: 'Arkania', areas: 2, rooms: 40 },
  ],
  areas: [
    { id: 'ivory', name: 'Ivory Waste', continentId: 'arkania', rooms: 30 },
    {
      id: 'jovar',
      name: 'Jovar',
      continentId: 'arkania',
      rooms: 10,
      subzones: [
        { id: 'jovar-kitchen', name: 'The Kitchens', rooms: 3 },
        { id: 'jovar-floor', name: 'Second Floor', rooms: 4 },
      ],
    },
    { id: 'palm', name: 'Palm Beach', continentId: 'tropica', rooms: 10 },
  ],
};

const apiWith = (result: Awaited<ReturnType<WorldMapApi['getIndex']>>): WorldMapApi =>
  ({ getIndex: jest.fn(async () => result) }) as unknown as WorldMapApi;

const readyApi = () => apiWith({ ok: true, value: index });

describe('AreaChecklist', () => {
  it('lists continents A to Z, each with its areas A to Z and the parts of an area under it', async () => {
    renderOpen(<AreaChecklist value="" onChange={jest.fn()} label="Areas" api={readyApi()} />);
    const list = await screen.findByRole('group', { name: 'Areas' });
    await waitFor(() => expect(within(list).getAllByRole('checkbox').length).toBe(5));
    expect(
      within(list)
        .getAllByRole('checkbox')
        .map((box) => box.parentElement?.textContent),
    ).toEqual(['Ivory Waste', 'Jovar', 'Second Floor', 'The Kitchens', 'Palm Beach']);
    expect(within(list).getByText('Arkania')).toBeInTheDocument();
    expect(list.textContent!.indexOf('Arkania')).toBeLessThan(list.textContent!.indexOf('Tropica'));
  });

  it('says none are picked, and marks the picked ones whatever their case', async () => {
    const { rerender } = renderOpen(<AreaChecklist value="" onChange={jest.fn()} label="Areas" api={readyApi()} />);
    expect(screen.getByText('None picked.')).toBeInTheDocument();
    rerender(<AreaChecklist value="ivory waste" onChange={jest.fn()} label="Areas" api={readyApi()} />);
    const box = await screen.findByRole('checkbox', { name: 'Ivory Waste' });
    expect(box).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Jovar' })).not.toBeChecked();
  });

  it('adds a ticked area to the list, keeps the others, and takes an unticked one out', async () => {
    const onChange = jest.fn();
    renderOpen(<AreaChecklist value="Jovar" onChange={onChange} label="Areas" api={readyApi()} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Ivory Waste' }));
    expect(onChange).toHaveBeenLastCalledWith('Jovar, Ivory Waste');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Jovar' }));
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('can pick a named part of an area', async () => {
    const onChange = jest.fn();
    renderOpen(<AreaChecklist value="" onChange={onChange} label="Areas" api={readyApi()} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'The Kitchens' }));
    expect(onChange).toHaveBeenLastCalledWith('The Kitchens');
  });

  it('narrows the list as the filter is typed, by continent, area or part', async () => {
    renderOpen(<AreaChecklist value="" onChange={jest.fn()} label="Areas" api={readyApi()} />);
    await screen.findByRole('checkbox', { name: 'Jovar' });
    fireEvent.change(screen.getByLabelText('Filter areas'), { target: { value: 'kitch' } });
    expect(screen.getByRole('checkbox', { name: 'Jovar' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Ivory Waste' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Filter areas'), { target: { value: 'tropica' } });
    expect(screen.getByRole('checkbox', { name: 'Palm Beach' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Jovar' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Filter areas'), { target: { value: 'zzz' } });
    expect(screen.getByText('No area matches.')).toBeInTheDocument();
  });

  it('shows a name the map does not know in the picked row, where it can be removed', async () => {
    const onChange = jest.fn();
    renderOpen(<AreaChecklist value="Old Name, Jovar" onChange={onChange} label="Areas" api={readyApi()} />);
    await screen.findByRole('checkbox', { name: 'Jovar' });
    fireEvent.click(screen.getByRole('button', { name: 'Remove Old Name' }));
    expect(onChange).toHaveBeenLastCalledWith('Jovar');
  });

  it('says the areas could not be loaded when the map cannot be read, and picked names can still go', async () => {
    const onChange = jest.fn();
    const api = apiWith({ ok: false, error: { kind: 'network' } } as never);
    renderOpen(<AreaChecklist value="Jovar" onChange={onChange} label="Areas" api={api} />);
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Jovar' }));
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('says so at once when there is no map client', () => {
    renderOpen(<AreaChecklist value="" onChange={jest.fn()} label="Areas" />);
    expect(screen.getByText(/could not be loaded/)).toBeInTheDocument();
  });

  it('says it is loading until the map answers', () => {
    const api = { getIndex: jest.fn(() => new Promise(() => undefined)) } as unknown as WorldMapApi;
    renderOpen(<AreaChecklist value="" onChange={jest.fn()} label="Areas" api={api} />);
    expect(screen.getByText(/Loading/)).toBeInTheDocument();
  });
});

describe('AreaChecklist as a pull-down', () => {
  it('shows only the picked chips and the button until it is opened, and counts the picked', () => {
    render(<AreaChecklist value="Jovar, Palm Beach" onChange={jest.fn()} label="Areas" api={readyApi()} />);
    expect(screen.getByRole('button', { name: /Pick areas \(2 picked\)/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('Filter areas')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Areas' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Jovar' })).toBeInTheDocument();
  });
});
