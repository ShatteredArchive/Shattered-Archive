import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { removeCustomTheme, resetCustomThemeStoreForTests, upsertCustomTheme } from '../../features/hudLayout/customThemeStore';
import type { CustomTheme } from '../../features/hudLayout/customThemeTypes';
import type { ThemeChoice } from '../../features/hudLayout/themeGroups';
import { getPalette } from '../../features/hudLayout/themePalettes';
import { ThemeGroupPicker } from './ThemeGroupPicker';

const ID_A = 'custom-3f2b8c1e-5a7d-4e9a-8b1c-2d3e4f5a6b7c';

function custom(over: Partial<CustomTheme> = {}): CustomTheme {
  return { id: ID_A, name: 'Mine', palette: JSON.parse(JSON.stringify(getPalette('level-9'))), updatedAt: 1, ...over };
}
const group = (key: 'light' | 'dark') => screen.getByRole('radiogroup').querySelector(`section[data-group="${key}"]`) as HTMLElement;

beforeEach(() => {
  window.localStorage.clear();
  resetCustomThemeStoreForTests();
});

describe('ThemeGroupPicker', () => {
  it('shows the two lists side by side, light first, with their counts', () => {
    render(<ThemeGroupPicker value="default" onChange={jest.fn()} />);
    const sections = Array.from(screen.getByRole('radiogroup').querySelectorAll('section')).map((s) => s.getAttribute('data-group'));
    expect(sections).toEqual(['light', 'dark']);
    expect(within(group('light')).getByText('Light themes')).toBeInTheDocument();
    expect(within(group('dark')).getByText('Dark themes')).toBeInTheDocument();
    const lightRows = within(group('light')).getAllByRole('radio').length;
    expect(within(group('light')).getByText(String(lightRows), { selector: 'span' })).toBeInTheDocument();
  });

  it('marks only the list of the chosen theme with the marker word, and checks only the chosen row', () => {
    render(<ThemeGroupPicker value="sky-high" onChange={jest.fn()} markerText="In use" />);
    expect(within(group('light')).getByText('In use')).toBeInTheDocument();
    expect(within(group('dark')).queryByText('In use')).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio', { checked: true })).toHaveLength(1);
    expect(screen.getByRole('radio', { checked: true })).toHaveTextContent('Sky High');
  });

  it('marks neither list, and checks nothing, when the value is in neither list', () => {
    render(<ThemeGroupPicker value={ID_A} onChange={jest.fn()} />);
    expect(screen.getByRole('radiogroup')).toHaveAttribute('data-active-group', 'none');
    expect(screen.queryByText('Current')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0);
  });

  it('calls onChange with the id of the row pressed, and with nothing else', () => {
    const onChange = jest.fn();
    render(<ThemeGroupPicker value="default" onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: /Level 9/ }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('level-9');
  });

  it('follows the custom-theme store: a theme made shows in its list with a Custom tag, and goes when deleted', () => {
    render(<ThemeGroupPicker value="default" onChange={jest.fn()} />);
    expect(screen.queryByText('Mine')).not.toBeInTheDocument();

    act(() => {
      upsertCustomTheme(custom());
    });
    const mine = screen.getByText('Mine').closest('button') as HTMLElement;
    expect(group('light').contains(mine)).toBe(true);
    expect(within(mine).getByText('Custom')).toBeInTheDocument();

    act(() => {
      removeCustomTheme(ID_A);
    });
    expect(screen.queryByText('Mine')).not.toBeInTheDocument();
  });

  it('uses the list it is given instead of the store, and says None yet for an empty list', () => {
    const only: ThemeChoice[] = [{ id: 'default', label: 'Default', group: 'dark', custom: false }];
    render(<ThemeGroupPicker value="default" onChange={jest.fn()} choices={only} />);
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(within(group('light')).getByText('None yet')).toBeInTheDocument();
    expect(within(group('dark')).queryByText('None yet')).not.toBeInTheDocument();
    act(() => {
      upsertCustomTheme(custom());
    });
    expect(screen.getAllByRole('radio')).toHaveLength(1);
  });
});
