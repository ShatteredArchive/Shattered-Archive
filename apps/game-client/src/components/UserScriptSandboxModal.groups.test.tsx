// The group row checkbox: empty (own settings) -> checked (all on) -> hyphen (all off) -> empty.
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import React from 'react';
import { loadGroupOverrides } from '../features/userScripts/groupOverridesStore';
import UserScriptSandboxModal from './UserScriptSandboxModal';

jest.mock('../features/auth/siteApi', () => ({
  SITE_ORIGIN: 'http://localhost:5000',
  siteApiBase: () => '/api/site',
}));

const SCRIPTS_KEY = 'shatteredArchive.userScripts.dsl-mud';
const script = (id: string, enabled: boolean, group: string) => ({
  id,
  name: id,
  kind: 'trigger',
  enabled,
  group,
  language: 'text',
  source: '',
  eventName: 'shatteredarchive:raw-data',
  matchText: 'x',
});

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(
    SCRIPTS_KEY,
    JSON.stringify([script('parry', true, 'combat/defense'), script('flee', false, 'combat')]),
  );
});

const open = () => render(<UserScriptSandboxModal isOpen onClose={() => undefined} connectionId="dsl-mud" />);
const box = (path: string) => screen.getByRole<HTMLInputElement>('checkbox', { name: `Override group ${path}` });
const state = (el: HTMLInputElement) => (el.indeterminate ? 'hyphen' : el.checked ? 'checked' : 'empty');

describe('UserScriptSandboxModal: group override checkbox', () => {
  it('cycles empty, checked, hyphen and back, without rewriting the scripts', () => {
    open();
    const saved = window.localStorage.getItem(SCRIPTS_KEY);
    expect(state(box('combat'))).toBe('empty');
    expect(screen.getByText('· disabled')).toBeInTheDocument();

    fireEvent.click(box('combat'));
    expect(state(box('combat'))).toBe('checked');
    expect(loadGroupOverrides('dsl-mud').trigger).toEqual({ combat: 'on' });
    expect(screen.getByText('· on by group')).toBeInTheDocument(); // flee only: parry is on already

    fireEvent.click(box('combat'));
    expect(state(box('combat'))).toBe('hyphen');
    expect(loadGroupOverrides('dsl-mud').trigger).toEqual({ combat: 'off' });
    expect(screen.getByText('· off by group')).toBeInTheDocument(); // parry only: flee is off already

    fireEvent.click(box('combat'));
    expect(state(box('combat'))).toBe('empty');
    expect(loadGroupOverrides('dsl-mud').trigger).toBeUndefined();
    expect(screen.queryByText(/by group/)).not.toBeInTheDocument();
    expect(window.localStorage.getItem(SCRIPTS_KEY)).toBe(saved);
  });

  it('says on a subgroup that the parent decides, and does not collapse the group when clicked', () => {
    open();
    fireEvent.click(box('combat'));

    expect(box('combat/defense')).toHaveAttribute('title', 'Decided by the override on "combat"');
    expect(screen.getByText('parry')).toBeInTheDocument();
  });

  it('shows the saved state when opened again', () => {
    const view = open();
    fireEvent.click(box('combat'));
    fireEvent.click(box('combat'));
    view.unmount();

    open();
    expect(state(box('combat'))).toBe('hyphen');
    expect(box('combat')).toHaveAttribute('title', "All off. Click to use each script's own setting.");
  });
});
