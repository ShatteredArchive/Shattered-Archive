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
