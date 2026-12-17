import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import React from 'react';
import type { PluginConfigSchema } from '@shatteredarchive/types-client';
import { PluginConfigEditor } from './PluginConfigEditor';

const mockUpdatePluginConfig = jest.fn();
const mockUpdateEnabled = jest.fn();
let mockRecord: { userConfig: Record<string, unknown> } | undefined;

jest.mock('../hooks/usePlugins', () => ({
  __esModule: true,
  default: () => ({
    getInstallRecord: () => mockRecord,
    updatePluginConfig: mockUpdatePluginConfig,
  }),
}));

jest.mock('../features/plugins/pluginHost', () => ({
  pluginHost: { updateEnabledPluginConfig: (...a: unknown[]) => mockUpdateEnabled(...a) },
}));

const SCHEMA: PluginConfigSchema = {
  defaults: { homeLocation: 'shadow', routeOverrides: '{}', label: 'x' },
  fields: [
    {
      key: 'homeLocation',
      type: 'select',
      label: 'Home',
      options: [
        { value: 'wargar', label: 'Wargar' },
        { value: 'shadow', label: 'Shadow' },
      ],
    },
    {
      key: 'routeOverrides',
      type: 'routes',
      label: 'Routes',
      groups: [
        { id: 'wargar', label: 'Hall: Wargar' },
        { id: 'shadow', label: 'Hall: Shadow' },
      ],
      routes: [
        { id: 'wargar:quest_master', group: 'wargar', label: 'Recall to the quest master', default: ['d'] },
        { id: 'shadow:quest_master', group: 'shadow', label: 'Recall to the quest master', default: ['s', 'e'] },
      ],
      focusGroupFrom: 'homeLocation',
    },
  ],
} as PluginConfigSchema;

beforeEach(() => {
  jest.clearAllMocks();
  mockRecord = undefined;
});

describe('PluginConfigEditor — the routes field', () => {
  it('opens on the group named by the field the schema points at (the saved home location)', () => {
    mockRecord = { userConfig: { homeLocation: 'wargar' } };
    render(<PluginConfigEditor connectionId="c1" pluginId={'questbot' as never} schema={SCHEMA} />);

    expect((screen.getByLabelText('Route group') as HTMLSelectElement).value).toBe('wargar');
    expect((screen.getByLabelText('Route commands, one per line') as HTMLTextAreaElement).value).toBe('d');
  });

  it('with nothing saved, falls back to the schema default home', () => {
    render(<PluginConfigEditor connectionId="c1" pluginId={'questbot' as never} schema={SCHEMA} />);
    expect((screen.getByLabelText('Route group') as HTMLSelectElement).value).toBe('shadow');
  });

  it('an edit is stored as the JSON of the edited route only, in storage and in the running plugin', () => {
    render(<PluginConfigEditor connectionId="c1" pluginId={'questbot' as never} schema={SCHEMA} />);

    fireEvent.change(screen.getByLabelText('Route commands, one per line'), { target: { value: 's\ns\ne' } });

    const expected = {
      homeLocation: 'shadow',
      routeOverrides: JSON.stringify({ 'shadow:quest_master': ['s', 's', 'e'] }),
      label: 'x',
    };
    expect(mockUpdatePluginConfig).toHaveBeenLastCalledWith('questbot', expected);
    expect(mockUpdateEnabled).toHaveBeenLastCalledWith('questbot', expected);
    expect(screen.getByText('Edited')).toBeInTheDocument();
  });

  it('Reset to default stores an empty override map again', () => {
    mockRecord = { userConfig: { routeOverrides: JSON.stringify({ 'shadow:quest_master': ['n'] }) } };
    render(<PluginConfigEditor connectionId="c1" pluginId={'questbot' as never} schema={SCHEMA} />);
    expect((screen.getByLabelText('Route commands, one per line') as HTMLTextAreaElement).value).toBe('n');

    fireEvent.click(screen.getByRole('button', { name: 'Reset to default' }));

    expect(mockUpdatePluginConfig).toHaveBeenLastCalledWith(
      'questbot',
      expect.objectContaining({ routeOverrides: '{}' }),
    );
    expect((screen.getByLabelText('Route commands, one per line') as HTMLTextAreaElement).value).toBe('s\ne');
  });
});

describe('PluginConfigEditor — the other field types', () => {
  const OTHER: PluginConfigSchema = {
    defaults: { count: 3, on: false, name: 'ann', notes: 'a', mode: 'x' },
    fields: [
      { key: 'count', type: 'number', label: 'Count', description: 'How many', min: 1, max: 9 },
      { key: 'on', type: 'boolean', label: 'Enabled', description: 'Switch it on' },
      { key: 'name', type: 'string', label: 'Name', description: 'Who', placeholder: 'a name' },
      { key: 'notes', type: 'textarea', label: 'Notes', description: 'More', placeholder: 'notes' },
      {
        key: 'mode',
        type: 'select',
        label: 'Mode',
        description: 'Which',
        options: [
          { value: 'x', label: 'Ex' },
          { value: 'y', label: 'Why' },
        ],
      },
    ],
  } as PluginConfigSchema;
  const view = () => render(<PluginConfigEditor connectionId="c1" pluginId={'p' as never} schema={OTHER} />);
  const last = () => mockUpdatePluginConfig.mock.calls.at(-1)![1] as Record<string, unknown>;

  it('shows the defaults and every description', () => {
    view();
    expect(screen.getByDisplayValue('3')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByDisplayValue('ann')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('notes')).toHaveValue('a');
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('x');
    for (const d of ['How many', 'Switch it on', 'Who', 'More', 'Which'])
      expect(screen.getByText(d)).toBeInTheDocument();
  });

  it('each edit is stored to the plugin store and the running plugin', () => {
    view();

    fireEvent.change(screen.getByDisplayValue('3'), { target: { value: '7' } });
    expect(last().count).toBe(7);
    fireEvent.change(screen.getByDisplayValue('7'), { target: { value: '' } });
    expect(last().count).toBeUndefined();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(last().on).toBe(true);

    fireEvent.change(screen.getByPlaceholderText('a name'), { target: { value: 'bob' } });
    expect(last().name).toBe('bob');

    fireEvent.change(screen.getByPlaceholderText('notes'), { target: { value: 'line1\nline2' } });
    expect(last().notes).toBe('line1\nline2');

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'y' } });
    expect(last()).toEqual({ count: undefined, on: true, name: 'bob', notes: 'line1\nline2', mode: 'y' });
    expect(mockUpdateEnabled).toHaveBeenLastCalledWith('p', last());
  });

  it('a field type it does not know renders nothing', () => {
    const { container } = render(
      <PluginConfigEditor
        connectionId="c1"
        pluginId={'p' as never}
        schema={{ defaults: {}, fields: [{ key: 'z', type: 'mystery', label: 'Z' }] } as unknown as PluginConfigSchema}
      />,
    );
    expect(container.textContent).toBe('');
  });
});

describe('PluginConfigEditor — optional schema parts', () => {
  it('works without defaults or descriptions, and a routes field without a focus field opens on its first group', () => {
    mockRecord = undefined;
    const schema = {
      fields: [
        { key: 'count', type: 'number', label: 'Count' },
        { key: 'on', type: 'boolean', label: 'Enabled' },
        { key: 'name', type: 'string', label: 'Name' },
        { key: 'notes', type: 'textarea', label: 'Notes' },
        { key: 'mode', type: 'select', label: 'Mode', options: [{ value: 'x', label: 'Ex' }] },
        {
          key: 'r',
          type: 'routes',
          label: 'Routes',
          groups: [{ id: 'g1', label: 'G1' }],
          routes: [{ id: 'g1:a', group: 'g1', label: 'A', default: ['n'] }],
        },
      ],
    } as unknown as PluginConfigSchema;
    render(<PluginConfigEditor connectionId="c1" pluginId={'p' as never} schema={schema} />);

    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect((screen.getByLabelText('Route group') as HTMLSelectElement).value).toBe('g1');
    expect((screen.getByLabelText('Route commands, one per line') as HTMLTextAreaElement).value).toBe('n');
  });
});
