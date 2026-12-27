import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  CHARACTER_LAYER_PREFIX,
  resetConfigCacheForTests,
  resolveConfig,
  USER_LAYER_KEY,
  type QuestLayer,
} from '../../features/questing/questConfig';
import { TAB_SETTINGS } from '../../features/questing/questWindowModel';
import { QuestSettingsPanel, type QuestSettingsPanelProps } from './QuestSettingsPanel';

const KEY = 'conn::tester';
const charLayer: QuestLayer = { kind: 'character', characterKey: KEY };
const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');

beforeEach(() => {
  localStorage.clear();
  resetConfigCacheForTests();
});

const panel = (keys: QuestSettingsPanelProps['keys'], layer: QuestLayer, characterKey: string | null = KEY) => (
  <QuestSettingsPanel keys={keys} layer={layer} characterKey={characterKey} characterName="Tester" />
);
const renderPanel = (...args: Parameters<typeof panel>) => render(panel(...args));

describe('QuestSettingsPanel: editing a text setting', () => {
  it('stores the user override, shows the origin and stores nothing when set back to the default', () => {
    renderPanel(['gemPouch'], { kind: 'user' }, null);
    const input = screen.getByLabelText('Gem pouch');
    expect(input).toHaveValue('gem pouch');
    expect(screen.getByText('built-in default')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'red pouch' } });
    expect(stored(USER_LAYER_KEY)).toEqual({ gemPouch: 'red pouch' });
    expect(screen.getByText('my default')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'gem pouch' } });
    expect(localStorage.getItem(USER_LAYER_KEY)).toBeNull();
    expect(screen.getByText('built-in default')).toBeInTheDocument();
  });

  it('keeps a value typed one character at a time', () => {
    renderPanel(['beeContainer'], { kind: 'user' }, null);
    const input = screen.getByLabelText('Beeswax earplugs container');
    for (const text of ['s', 'sh', 'she', 'shelf']) fireEvent.change(input, { target: { value: text } });
    expect(input).toHaveValue('shelf');
    expect(resolveConfig(null).beeContainer).toBe('shelf');
  });
});

describe('QuestSettingsPanel: booleans, selects and the textarea', () => {
  it('writes a checkbox, a select and a textarea', () => {
    renderPanel(['autoRestart', 'questDifficulty', 'afterPickupRules'], { kind: 'user' }, null);
    fireEvent.click(screen.getByLabelText('Auto-restart'));
    fireEvent.change(screen.getByLabelText('Quest difficulty'), { target: { value: 'normal' } });
    fireEvent.change(screen.getByLabelText('After the item is picked up'), { target: { value: '[1]' } });
    expect(stored(USER_LAYER_KEY)).toEqual({ autoRestart: false, questDifficulty: 'normal', afterPickupRules: '[1]' });
  });
});

describe('QuestSettingsPanel: the character scope', () => {
  it('writes the character layer only and gives back the user default with one click', () => {
    localStorage.setItem(USER_LAYER_KEY, JSON.stringify({ gemPouch: 'user pouch' }));
    resetConfigCacheForTests();
    renderPanel(['gemPouch'], charLayer);
    const input = screen.getByLabelText('Gem pouch');
    expect(input).toHaveValue('user pouch');
    expect(screen.getByText('my default')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'own pouch' } });
    expect(stored(CHARACTER_LAYER_PREFIX + KEY)).toEqual({ gemPouch: 'own pouch' });
    expect(stored(USER_LAYER_KEY)).toEqual({ gemPouch: 'user pouch' });
    expect(screen.getByText('this character')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Use my default' }));
    expect(localStorage.getItem(CHARACTER_LAYER_PREFIX + KEY)).toBeNull();
    expect(screen.getByLabelText('Gem pouch')).toHaveValue('user pouch');
  });

  it('shows no take-back button for a value the layer does not own', () => {
    renderPanel(['gemPouch'], charLayer);
    expect(screen.queryByRole('button', { name: /Use/ })).toBeNull();
  });

  it('lets a user default reach a character that never set it', () => {
    const { rerender } = renderPanel(['gemPouch'], { kind: 'user' });
    fireEvent.change(screen.getByLabelText('Gem pouch'), { target: { value: 'shared' } });
    expect(resolveConfig(KEY).gemPouch).toBe('shared');
    rerender(panel(['gemPouch'], charLayer));
    expect(screen.getByLabelText('Gem pouch')).toHaveValue('shared');
  });

  it('says a character that set the field itself keeps its own value when the user default is edited', () => {
    localStorage.setItem(CHARACTER_LAYER_PREFIX + KEY, JSON.stringify({ gemPouch: 'mine' }));
    resetConfigCacheForTests();
    renderPanel(['gemPouch'], { kind: 'user' });
    fireEvent.change(screen.getByLabelText('Gem pouch'), { target: { value: 'shared' } });
    expect(screen.getByText(/Tester keeps its own value/)).toBeInTheDocument();
    expect(resolveConfig(KEY).gemPouch).toBe('mine');
  });

  it('gives back the built-in default under my defaults', () => {
    localStorage.setItem(USER_LAYER_KEY, JSON.stringify({ gemPouch: 'x' }));
    resetConfigCacheForTests();
    renderPanel(['gemPouch'], { kind: 'user' }, null);
    fireEvent.click(screen.getByRole('button', { name: 'Use the built-in default' }));
    expect(localStorage.getItem(USER_LAYER_KEY)).toBeNull();
    expect(screen.getByLabelText('Gem pouch')).toHaveValue('gem pouch');
  });
});

describe('QuestSettingsPanel: every tab renders a field per key', () => {
  it.each(Object.entries(TAB_SETTINGS))('%s', (_tab, keys) => {
    const { container } = renderPanel(keys, { kind: 'user' }, null);
    expect(container.querySelectorAll('[data-setting]').length).toBe(keys.length);
  });
});

describe('QuestSettingsPanel: the (i) help', () => {
  it('keeps the long text hidden until the (i) of that field is pressed, and hides it again', () => {
    renderPanel(['gemGoldThreshold', 'debug'], { kind: 'user' }, null);
    expect(screen.getByText('The gold you need to stop at the gem store after a hand-in.')).toBeInTheDocument();
    expect(screen.queryByText(/Default 550, the price of one blue gem/)).toBeNull();
    const info = screen.getByRole('button', { name: 'Help: Gem buy gold threshold' });
    fireEvent.click(info);
    expect(screen.getByText(/Default 550, the price of one blue gem/)).toBeInTheDocument();
    expect(info).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(info);
    expect(screen.queryByText(/Default 550, the price of one blue gem/)).toBeNull();
  });

  it('opens one field at a time without touching the others, and gives a field with no help no (i)', () => {
    renderPanel(['gemGoldThreshold', 'gemBluePrice', 'debug'], { kind: 'user' }, null);
    fireEvent.click(screen.getByRole('button', { name: 'Help: Blue gem price (gold)' }));
    expect(screen.getByText(/Change this when the price changes/)).toBeInTheDocument();
    expect(screen.queryByText(/Default 550, the price of one blue gem/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Help: Debug logging' })).toBeNull();
  });
});

describe('QuestSettingsPanel: the lists', () => {
  it('shows the areas to avoid as a checklist with a filter, and says when the map cannot be read', () => {
    renderPanel(['avoidAreas'], { kind: 'user' }, null);
    // the list is pulled down from a button, and is not shown until then
    expect(screen.queryByLabelText('Filter areas')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Pick areas/ }));
    expect(screen.getByLabelText('Filter areas')).toBeInTheDocument();
    expect(screen.getByText(/could not be loaded/)).toBeInTheDocument();
  });

  it('removes a picked area from the avoid list and stores the rest', () => {
    localStorage.setItem(USER_LAYER_KEY, JSON.stringify({ avoidAreas: 'Ivory Waste, Jovar' }));
    resetConfigCacheForTests();
    renderPanel(['avoidAreas'], { kind: 'user' }, null);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ivory Waste' }));
    expect(stored(USER_LAYER_KEY)).toEqual({ avoidAreas: 'Jovar' });
  });

  it('shows the travel spells as an ability list with the commands in use, and stores a command added', async () => {
    renderPanel(['travelBuffs'], { kind: 'user' }, null);
    expect(screen.getByLabelText('Command 1')).toHaveValue('c fly');
    fireEvent.change(screen.getByLabelText('Add a command'), { target: { value: "cast 'sanctuary'" } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(stored(USER_LAYER_KEY)).toEqual({ travelBuffs: "c fly, c pass, c invis self, cast 'sanctuary'" });
  });

  it('shows the routes of the home in use first, including the task master to gem store route, and follows a change of home', () => {
    const { rerender } = render(
      <QuestSettingsPanel
        keys={['routeOverrides']}
        layer={{ kind: 'user' }}
        characterKey={null}
        characterName={null}
        focusGroup="shadow"
      />,
    );
    expect(screen.getByLabelText('Route group')).toHaveValue('shadow');
    expect(
      screen.getByRole('option', { name: 'Task master to the gem store (ends with the buy command)' }),
    ).toBeInTheDocument();
    rerender(
      <QuestSettingsPanel
        keys={['routeOverrides']}
        layer={{ kind: 'user' }}
        characterKey={null}
        characterName={null}
        focusGroup="verm"
      />,
    );
    expect(screen.getByLabelText('Route group')).toHaveValue('verm');
  });
});
