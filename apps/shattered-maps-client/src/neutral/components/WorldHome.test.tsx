import { fireEvent, render, screen, within } from '@testing-library/react';
import { WHO, WORLDS_LISTED } from '../../testing/serviceFakes';
import type { WhoAmI, WorldInfo } from '../service/serviceClient';
import WorldHome, { type WorldHomeProps } from './WorldHome';

/**
 * The "Open a map" screen: what each world holds, where its first copy comes from, and why a button is off. Found by roles, names and
 * text (RTEST-01), never by styling; the server decides what an account may do, this only reads `who.can`.
 */

const [dsl, sandbox] = WORLDS_LISTED();
const filled = (world: WorldInfo): WorldInfo => ({ ...world, empty: false, revision: 3, counts: { areas: 2, rooms: 3 }, savedAt: '2026-12-25T10:00:00.000Z' });

function show(who: WhoAmI, worlds: WorldInfo[], over: Partial<WorldHomeProps> = {}) {
  const calls = { open: jest.fn(), load: jest.fn(), empty: jest.fn(), signOut: jest.fn() };
  render(
    <WorldHome who={who} worlds={worlds} signInUrl="/api/sso/start" busy={null} failure={null} onOpen={calls.open} onLoad={calls.load} onStartEmpty={calls.empty} onSignOut={calls.signOut} {...over} />,
  );
  return calls;
}
const card = (name: string) => screen.getByRole('listitem', { name });
const inCard = (name: string, role: 'button', label: string | RegExp) => within(card(name)).getByRole(role, { name: label }) as HTMLButtonElement;

describe('what each card says', () => {
  it('has a card for each world with what it holds, when it was saved and where its first copy comes from', () => {
    show(WHO.builder(), [filled(dsl), sandbox]);
    expect(screen.getByRole('heading', { name: 'Open a map' })).toBeTruthy();
    const first = within(card('The DSL'));
    expect(first.getByText('Revision 3 · 2 areas · 3 rooms · saved 2026-12-25')).toBeTruthy();
    expect(first.getByText('First copy from the DSL’s published map folder')).toBeTruthy();
    const second = within(card('The Simulacrum'));
    expect(second.getByText('Nothing here yet: this world has no map.')).toBeTruthy();
    expect(second.getByText('First copy from the MUD Builder’s area files')).toBeTruthy();
  });

  it('says "1 area" and "1 room" in the singular, and leaves out a save time it was not given', () => {
    show(WHO.anonymous(), [{ ...filled(dsl), counts: { areas: 1, rooms: 1 }, savedAt: null }]);
    expect(screen.getByText('Revision 3 · 1 area · 1 room')).toBeTruthy();
  });

  it('says when a world’s source is not set up on this server', () => {
    show(WHO.builder(), [{ ...sandbox, configured: false }]);
    expect(screen.getByText('First copy from the MUD Builder’s area files (not set up on this server)')).toBeTruthy();
  });

  it('says a stored map that cannot be read is left alone, and offers nothing for it', () => {
    show(WHO.manager(), [{ ...dsl, empty: false, unreadable: true, revision: null }]);
    expect(screen.getByText('The stored map could not be read, so it is left untouched.')).toBeTruthy();
    expect(within(card('The DSL')).queryAllByRole('button')).toHaveLength(0);
  });

  it('says so when the server lists no world this editor knows', () => {
    show(WHO.anonymous(), []);
    expect(screen.getByText('This server holds no world this editor knows.')).toBeTruthy();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});

describe('opening a world that has a map', () => {
  it('is open to anyone, even a visitor who is not signed in', () => {
    const calls = show(WHO.anonymous(), [filled(dsl), filled(sandbox)]);
    fireEvent.click(inCard('The Simulacrum', 'button', 'Open'));
    expect(calls.open).toHaveBeenCalledWith('sandbox');
    expect(within(card('The DSL')).getByRole('button', { name: 'Open' })).toBeTruthy();
  });

  it('is not offered for a world with no map', () => {
    show(WHO.builder(), [sandbox]);
    expect(within(card('The Simulacrum')).queryByRole('button', { name: 'Open' })).toBeNull();
  });
});

describe('loading an empty world from its source (E13)', () => {
  it('is on for a builder when the server has the source, and asks the page to load it', () => {
    const calls = show(WHO.builder(), [sandbox]);
    const load = inCard('The Simulacrum', 'button', 'Load from source');
    expect(load.disabled).toBe(false);
    fireEvent.click(load);
    expect(calls.load).toHaveBeenCalledWith('sandbox');
    expect(screen.queryByText(/Sign in to|not allowed|no source/)).toBeNull();
  });

  it('is off for a visitor, with the reason and the way to sign in', () => {
    show(WHO.anonymous(), [sandbox]);
    const load = inCard('The Simulacrum', 'button', 'Load from source');
    expect(load.disabled).toBe(true);
    expect(load.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(load.getAttribute('aria-describedby') as string)?.textContent).toBe('Sign in to fill a world from its source.');
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/api/sso/start');
    expect(screen.getByText('View only')).toBeTruthy();
  });

  it('is off for a visitor when signing in is not set up, and says that instead of offering a link', () => {
    show(WHO.anonymousNoSignIn(), [sandbox]);
    expect(screen.getByText('Signing in is not set up on this server, so the map can only be looked at.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  });

  it('is off for a trusted account, which may edit but not fill a world', () => {
    show(WHO.trusted(), [sandbox]);
    expect(inCard('The Simulacrum', 'button', 'Load from source').disabled).toBe(true);
    expect(screen.getByText('Your account is not allowed to fill a world from its source.')).toBeTruthy();
  });

  it('is off for everyone while the server has no source for the world, and says that first', () => {
    show(WHO.anonymous(), [{ ...sandbox, configured: false }]);
    expect(inCard('The Simulacrum', 'button', 'Load from source').disabled).toBe(true);
    expect(screen.getByText('This server has no source set up for this world.')).toBeTruthy();
    expect(screen.queryByText('Sign in to fill a world from its source.')).toBeNull();
  });

  it('keeps the other choice open for a builder when the source is missing: start an empty map by hand', () => {
    const calls = show(WHO.builder(), [{ ...sandbox, configured: false }]);
    const start = inCard('The Simulacrum', 'button', 'Start with an empty map instead');
    expect(start.disabled).toBe(false);
    fireEvent.click(start);
    expect(calls.empty).toHaveBeenCalledWith('sandbox');
    expect(calls.load).not.toHaveBeenCalled();
  });

  it('is off while a load is running: the one being loaded says so, and nothing else can be started', () => {
    show(WHO.builder(), [filled(dsl), sandbox], { busy: 'sandbox' });
    expect(inCard('The Simulacrum', 'button', 'Loading from source…').disabled).toBe(true);
    expect(inCard('The Simulacrum', 'button', 'Start with an empty map instead').disabled).toBe(true);
    expect(inCard('The DSL', 'button', 'Open').disabled).toBe(true);
  });

  it('shows what went wrong under the world it went wrong for, in the server’s words, and leaves the buttons ready to try again', () => {
    show(WHO.builder(), [filled(dsl), sandbox], { failure: { world: 'sandbox', message: 'The Builder did not answer in time.' } });
    expect(within(card('The Simulacrum')).getByRole('alert').textContent).toBe('The Builder did not answer in time.');
    expect(within(card('The DSL')).queryByRole('alert')).toBeNull();
    expect(inCard('The Simulacrum', 'button', 'Load from source').disabled).toBe(false);
  });

  it('shows a failure that names no world above the cards', () => {
    show(WHO.builder(), [sandbox], { failure: { world: null, message: 'Your sign-in ended.' } });
    expect(screen.getByRole('alert').textContent).toBe('Your sign-in ended.');
    expect(within(card('The Simulacrum')).queryByRole('alert')).toBeNull();
  });
});

describe('the account line', () => {
  it('names a signed-in account and its tier, and signs out on request', () => {
    const calls = show(WHO.manager(), [filled(dsl)]);
    expect(screen.getByText('test-manager')).toBeTruthy();
    expect(screen.getByText('(manager)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(calls.signOut).toHaveBeenCalledTimes(1);
  });

  it('calls an account with no tier a user', () => {
    show({ ...WHO.noRole(), tier: null }, [filled(dsl)]);
    expect(screen.getByText('(user)')).toBeTruthy();
  });
});
