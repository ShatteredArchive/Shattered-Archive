import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { __setUserDataStoreForTests } from '../../features/autoleveling/autoleveling-user-data';
import { memoryKvStore } from '../../features/autoleveling/autoleveling-idb';
import type { AutoPilotAbility, AutoPilotClass } from '../../features/autoleveling/autoleveling-content-types';
import { PROFILE_STORAGE_KEY, resetCharacterProfileForTests } from '../../features/character/characterProfile';
import { AbilityChecklist } from './AbilityChecklist';

/** The lists are pulled down from a button: open it, as the player does before picking. */
function renderOpen(ui: React.ReactElement) {
  const view = render(ui);
  fireEvent.click(screen.getByRole('button', { name: /^Pick / }));
  return view;
}

const ability = (name: string, type: AutoPilotAbility['type'], level: number): AutoPilotAbility => ({
  name,
  type,
  level,
  groups: [],
});
const warrior: AutoPilotClass = {
  name: 'Warrior',
  mortalClass: 1,
  isReclass: false,
  classGroup: 'Warrior',
  abilities: [ability('Bash', 'skill', 1), ability('Fly', 'spell', 12), ability('Pass Door', 'spell', 30)],
};
const catalog = async () => [warrior];

const KEY = 'conn::ann';
const knowProfile = (): void => {
  window.localStorage.setItem(
    PROFILE_STORAGE_KEY,
    JSON.stringify({
      characters: { [KEY]: { level: 20, className: 'Warrior', raceName: 'Elf', seenAt: 1, classSeenAt: 1 } },
    }),
  );
  resetCharacterProfileForTests();
};

beforeEach(() => {
  window.localStorage.clear();
  resetCharacterProfileForTests();
  __setUserDataStoreForTests(memoryKvStore());
});

const mount = (value: string, onChange = jest.fn(), characterKey: string | null = KEY, loadCatalog = catalog) => {
  renderOpen(
    <AbilityChecklist
      value={value}
      onChange={onChange}
      label="Travel spells"
      characterKey={characterKey}
      loadCatalog={loadCatalog}
    />,
  );
  return onChange;
};

describe('AbilityChecklist', () => {
  it("lists the class's abilities grouped as Autopilot's picker does, with the level tags, and names the race and class", async () => {
    knowProfile();
    mount('');
    expect(await screen.findByRole('checkbox', { name: 'Fly (L12)' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Pass Door (L30 — above your level)' })).toBeInTheDocument();
    expect(screen.getByText('Skills')).toBeInTheDocument();
    expect(screen.getByText('Spells')).toBeInTheDocument();
    expect(screen.getByText('Abilities of Elf Warrior')).toBeInTheDocument();
  });

  it('says the class is the default when the game has not shown one', async () => {
    mount('', jest.fn(), null);
    expect(await screen.findByText(/the default class/)).toBeInTheDocument();
  });

  it('ticks a spell by adding its cast command, and unticks it by taking every form of that command out', async () => {
    knowProfile();
    const onChange = mount("c fly, cast 'sanctuary'");
    const box = await screen.findByRole('checkbox', { name: 'Fly (L12)' });
    expect(box).toBeChecked(); // "c fly" is the same spell as cast 'fly'
    fireEvent.click(box);
    expect(onChange).toHaveBeenLastCalledWith("cast 'sanctuary'");
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pass Door (L30 — above your level)' }));
    expect(onChange).toHaveBeenLastCalledWith("c fly, cast 'sanctuary', cast 'pass door'");
  });

  it('narrows the list as the filter is typed', async () => {
    knowProfile();
    mount('');
    await screen.findByRole('checkbox', { name: 'Fly (L12)' });
    fireEvent.change(screen.getByLabelText('Filter abilities'), { target: { value: 'pass' } });
    expect(screen.queryByRole('checkbox', { name: 'Fly (L12)' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: /Pass Door/ })).toBeInTheDocument();
  });

  it('edits a command in its row, removes one, and says when none are set', async () => {
    knowProfile();
    const onChange = mount("c fly, cast 'bless'");
    await screen.findByRole('checkbox', { name: 'Fly (L12)' });
    fireEvent.change(screen.getByLabelText('Command 2'), { target: { value: "cast 'sanctuary'" } });
    expect(onChange).toHaveBeenLastCalledWith("c fly, cast 'sanctuary'");
    fireEvent.click(screen.getByRole('button', { name: 'Remove c fly' }));
    expect(onChange).toHaveBeenLastCalledWith("cast 'bless'");
  });

  it('moves a command up or down one place, which is the order it is sent in', async () => {
    knowProfile();
    const onChange = mount("c fly, c pass, cast 'bless'");
    await screen.findByRole('checkbox', { name: 'Fly (L12)' });
    fireEvent.click(screen.getByRole('button', { name: 'Move c pass up' }));
    expect(onChange).toHaveBeenLastCalledWith("c pass, c fly, cast 'bless'");
    fireEvent.click(screen.getByRole('button', { name: 'Move c pass down' }));
    expect(onChange).toHaveBeenLastCalledWith("c fly, cast 'bless', c pass");
  });

  it('cannot move the first command up or the last one down', async () => {
    knowProfile();
    const onChange = mount('c fly, c pass');
    await screen.findByRole('checkbox', { name: 'Fly (L12)' });
    expect(screen.getByRole('button', { name: 'Move c fly up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move c pass down' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move c fly down' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Move c pass up' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Move c fly up' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('says none are cast for an empty list', async () => {
    knowProfile();
    mount('');
    expect(await screen.findByText('None: no spell is cast.')).toBeInTheDocument();
  });

  it('adds a command typed by hand, with the button or Enter, and ignores a blank one', async () => {
    knowProfile();
    const onChange = mount('c fly');
    await screen.findByRole('checkbox', { name: 'Fly (L12)' });
    const add = screen.getByLabelText('Add a command');
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    fireEvent.change(add, { target: { value: "cast 'haste'" } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onChange).toHaveBeenLastCalledWith("c fly, cast 'haste'");
    expect(add).toHaveValue('');
    fireEvent.change(add, { target: { value: 'quaff blue' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('c fly, quaff blue');
    onChange.mockClear();
    fireEvent.keyDown(add, { key: 'Enter' }); // nothing typed
    expect(onChange).not.toHaveBeenCalled();
  });

  it('still offers hand-typed commands when the class catalog cannot be read', async () => {
    knowProfile();
    mount('', jest.fn(), KEY, () => Promise.reject(new Error('offline')));
    expect(await screen.findByText(/No abilities are known/)).toBeInTheDocument();
    expect(screen.getByLabelText('Add a command')).toBeInTheDocument();
  });

  it('says it is loading until the catalog arrives', () => {
    mount('', jest.fn(), null, () => new Promise(() => undefined));
    expect(screen.getByText('Loading the class abilities…')).toBeInTheDocument();
  });
});

describe('AbilityChecklist as a pull-down', () => {
  it('keeps the abilities out of sight until the button is pressed, but shows the commands in use', async () => {
    render(
      <AbilityChecklist
        value="c fly"
        onChange={jest.fn()}
        label="Travel spells"
        characterKey={KEY}
        loadCatalog={catalog}
      />,
    );
    expect(screen.getByRole('button', { name: /Pick abilities \(1 in the list\)/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('Filter abilities')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Travel spells' })).toBeNull();
    expect(screen.getByLabelText('Command 1')).toHaveValue('c fly');
  });
});

describe('AbilityChecklist pull-down behaviour', () => {
  it('counts the commands in use on its button as they change', () => {
    const { rerender } = render(
      <AbilityChecklist
        value="c fly"
        onChange={jest.fn()}
        label="Travel spells"
        characterKey={KEY}
        loadCatalog={catalog}
      />,
    );
    expect(screen.getByRole('button', { name: /Pick abilities \(1 in the list\)/ })).toBeInTheDocument();
    rerender(
      <AbilityChecklist
        value="c fly, c pass"
        onChange={jest.fn()}
        label="Travel spells"
        characterKey={KEY}
        loadCatalog={catalog}
      />,
    );
    expect(screen.getByRole('button', { name: /Pick abilities \(2 in the list\)/ })).toBeInTheDocument();
  });

  it('stays open while a spell is ticked inside it', async () => {
    knowProfile();
    const onChange = jest.fn();
    renderOpen(
      <AbilityChecklist value="" onChange={onChange} label="Travel spells" characterKey={KEY} loadCatalog={catalog} />,
    );
    fireEvent.click(await screen.findByRole('checkbox', { name: /Fly/ }));
    expect(onChange).toHaveBeenCalledWith("cast 'fly'");
    expect(screen.getByRole('group', { name: 'Travel spells' })).toBeInTheDocument();
  });

  it('keeps the filter inside the pull-down: typing narrows the abilities and the commands in use stay listed', async () => {
    knowProfile();
    renderOpen(
      <AbilityChecklist
        value="c fly"
        onChange={jest.fn()}
        label="Travel spells"
        characterKey={KEY}
        loadCatalog={catalog}
      />,
    );
    await screen.findByRole('checkbox', { name: /Bash/ });
    fireEvent.change(screen.getByLabelText('Filter abilities'), { target: { value: 'pass' } });
    expect(screen.queryByRole('checkbox', { name: /Bash/ })).toBeNull();
    expect(screen.getByRole('checkbox', { name: /Pass Door/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Command 1')).toHaveValue('c fly');
  });
});
