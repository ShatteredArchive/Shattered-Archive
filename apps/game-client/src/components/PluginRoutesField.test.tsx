import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import React from 'react';
import type { PluginConfigFieldRoutes } from '@shatteredarchive/types-client';
import { PluginRoutesField } from './PluginRoutesField';
import { MAX_COMMAND_LENGTH } from '../features/plugins/routeOverrides';

const FIELD: PluginConfigFieldRoutes = {
  key: 'routeOverrides',
  type: 'routes',
  label: 'Routes',
  description: 'Edit a route; Reset puts the default back.',
  groups: [
    { id: 'wargar', label: 'Hall: Wargar' },
    { id: 'shadow', label: 'Hall: Shadow' },
  ],
  routes: [
    { id: 'wargar:quest_master', group: 'wargar', label: 'Recall to the quest master', default: ['d', 'n'] },
    {
      id: 'shadow:quest_master',
      group: 'shadow',
      label: 'Recall to the quest master',
      default: ['s', 'open south', 's'],
    },
    { id: 'shadow:rest_command', group: 'shadow', label: 'Resting commands', default: ['land', 'rest blanket'] },
    { id: 'shadow:gem_merchant', group: 'shadow', label: 'Gem merchant', default: [] },
  ],
  focusGroupFrom: 'homeLocation',
};

/** A parent that holds the stored value, as the config dialog does. */
const Harness: React.FC<{ initial?: string; focusGroup?: string; onValue?: (v: string) => void }> = ({
  initial = '{}',
  focusGroup,
  onValue,
}) => {
  const [value, setValue] = React.useState(initial);
  return (
    <PluginRoutesField
      field={FIELD}
      value={value}
      focusGroup={focusGroup}
      onChange={(v) => {
        setValue(v);
        onValue?.(v);
      }}
    />
  );
};

const commands = () => screen.getByLabelText('Route commands, one per line') as HTMLTextAreaElement;
const group = () => screen.getByLabelText('Route group') as HTMLSelectElement;
const route = () => screen.getByLabelText('Route') as HTMLSelectElement;
const type = (text: string) => fireEvent.change(commands(), { target: { value: text } });

describe('PluginRoutesField', () => {
  it('opens on the focused group and its first route, showing the default commands, one per line, marked Default', () => {
    render(<Harness focusGroup="shadow" />);
    expect(group().value).toBe('shadow');
    expect(route().value).toBe('shadow:quest_master');
    expect(commands().value).toBe('s\nopen south\ns');
    expect(screen.getByText('Default')).toBeInTheDocument();
    expect(screen.getByText('3 commands')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeDisabled();
  });

  it('opens on the first group when the focused one does not exist or none is given', () => {
    const { unmount } = render(<Harness focusGroup="nowhere" />);
    expect(group().value).toBe('wargar');
    unmount();
    render(<Harness />);
    expect(group().value).toBe('wargar');
  });

  it('editing stores only that route, marks it Edited, and shows the default beneath it', () => {
    const onValue = jest.fn();
    render(<Harness focusGroup="shadow" onValue={onValue} />);

    type('s\nopen south\nopen south\ns');

    expect(onValue).toHaveBeenLastCalledWith(
      JSON.stringify({ 'shadow:quest_master': ['s', 'open south', 'open south', 's'] }),
    );
    expect(screen.getByText('Edited')).toBeInTheDocument();
    expect(screen.getByText('4 commands')).toBeInTheDocument();
    expect(screen.getByTestId('route-default')).toHaveTextContent('Default: s, open south, s');
    expect(screen.getByRole('option', { name: 'Recall to the quest master (edited)' })).toBeInTheDocument();
  });

  it('Reset to default removes the override and puts the default text back', () => {
    const onValue = jest.fn();
    render(<Harness focusGroup="shadow" onValue={onValue} />);
    type('n');

    fireEvent.click(screen.getByRole('button', { name: 'Reset to default' }));

    expect(onValue).toHaveBeenLastCalledWith('{}');
    expect(commands().value).toBe('s\nopen south\ns');
    expect(screen.getByText('Default')).toBeInTheDocument();
    expect(screen.queryByTestId('route-default')).toBeNull();
  });

  it('typing the default back is the same as a reset: nothing is stored', () => {
    const onValue = jest.fn();
    render(<Harness focusGroup="shadow" onValue={onValue} />);
    type('n');
    type('s\nopen south\ns');
    expect(onValue).toHaveBeenLastCalledWith('{}');
    expect(screen.getByText('Default')).toBeInTheDocument();
  });

  it('an emptied route is an edit (no commands), not a reset, and a route whose default is empty can be filled', () => {
    const onValue = jest.fn();
    render(<Harness focusGroup="shadow" onValue={onValue} />);
    type('');
    expect(onValue).toHaveBeenLastCalledWith(JSON.stringify({ 'shadow:quest_master': [] }));
    expect(screen.getByText('0 commands')).toBeInTheDocument();

    fireEvent.change(route(), { target: { value: 'shadow:gem_merchant' } });
    expect(commands().value).toBe('');
    type('e\nbuy blue');
    expect(onValue).toHaveBeenLastCalledWith(
      JSON.stringify({ 'shadow:quest_master': [], 'shadow:gem_merchant': ['e', 'buy blue'] }),
    );
    expect(screen.getByText('2 commands')).toBeInTheDocument();
  });

  it('shows a stored edit when it opens, and each route keeps its own text when you switch between them', () => {
    render(<Harness initial={JSON.stringify({ 'shadow:rest_command': ['sleep'] })} focusGroup="shadow" />);
    expect(commands().value).toBe('s\nopen south\ns');

    fireEvent.change(route(), { target: { value: 'shadow:rest_command' } });
    expect(commands().value).toBe('sleep');
    expect(screen.getByText('Edited')).toBeInTheDocument();

    fireEvent.change(group(), { target: { value: 'wargar' } });
    expect(route().value).toBe('wargar:quest_master');
    expect(commands().value).toBe('d\nn');
    expect(screen.getByText('Default')).toBeInTheDocument();
  });

  it('does not save text that is not a valid route, and says why', () => {
    const onValue = jest.fn();
    render(<Harness focusGroup="shadow" onValue={onValue} />);

    type('x'.repeat(MAX_COMMAND_LENGTH + 1));

    expect(onValue).not.toHaveBeenCalled();
    expect(screen.getByText(/Not saved: a command is limited to/)).toBeInTheDocument();
    expect(screen.getByText('not saved')).toBeInTheDocument();
    expect(screen.getByText('Default')).toBeInTheDocument();
  });

  it('offers to reset every edited route of the group at once, only when more than one is edited', () => {
    const onValue = jest.fn();
    render(
      <Harness
        initial={JSON.stringify({
          'shadow:quest_master': ['n'],
          'shadow:rest_command': ['sleep'],
          'wargar:quest_master': ['x'],
        })}
        focusGroup="shadow"
        onValue={onValue}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reset all 2 in this group' }));

    expect(onValue).toHaveBeenLastCalledWith(JSON.stringify({ 'wargar:quest_master': ['x'] })); // the other group's edit stays
    expect(commands().value).toBe('s\nopen south\ns');
    expect(screen.queryByRole('button', { name: /Reset all/ })).toBeNull();
  });

  it('a damaged stored value is shown as the defaults', () => {
    render(<Harness initial={'{"shadow:quest_master": ["n"'} focusGroup="shadow" />);
    expect(commands().value).toBe('s\nopen south\ns');
    expect(screen.getByText('Default')).toBeInTheDocument();
  });

  it('a field with no groups at all says so and offers nothing to pick', () => {
    render(<PluginRoutesField field={{ ...FIELD, groups: [], routes: [] }} value="{}" onChange={jest.fn()} />);
    expect(screen.getByText('No routes.')).toBeInTheDocument();
    expect(screen.getByLabelText('Route group').querySelectorAll('option')).toHaveLength(0);
  });

  it('switching to a group that has no routes shows "No routes.", and switching back restores the editor', () => {
    render(
      <PluginRoutesField
        field={{ ...FIELD, groups: [...FIELD.groups, { id: 'empty', label: 'Hall: Empty' }] }}
        value="{}"
        focusGroup="shadow"
        onChange={jest.fn()}
      />,
    );

    fireEvent.change(group(), { target: { value: 'empty' } });
    expect(screen.getByText('No routes.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Route commands, one per line')).toBeNull();

    fireEvent.change(group(), { target: { value: 'shadow' } });
    expect(commands().value).toBe('s\nopen south\ns');
  });

  it('with no routes in the group says so instead of showing an editor', () => {
    render(
      <PluginRoutesField
        field={{ ...FIELD, groups: [{ id: 'g', label: 'G' }], routes: [] }}
        value="{}"
        onChange={jest.fn()}
      />,
    );
    expect(screen.getByText('No routes.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Route commands, one per line')).toBeNull();
  });
});
