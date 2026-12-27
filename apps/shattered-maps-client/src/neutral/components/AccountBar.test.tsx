import { screen } from '@testing-library/react';
import { renderEditor } from '../../testing/renderEditor';
import { PUBLISH_ON, WHO, WORLDS_LISTED, scriptedClient } from '../../testing/serviceFakes';
import type { WorldInfo } from '../service/serviceClient';

/** Who is offered Publish, and what the bar says about what was published (E10, E13). */

const listed = (dsl: Partial<WorldInfo>): WorldInfo[] => WORLDS_LISTED().map((w) => (w.id === 'dsl' ? { ...w, ...dsl } : w));
const offered = () => screen.queryByRole('button', { name: /^Publish…/ });

describe('the Publish button', () => {
  it.each([
    ['a viewer', WHO.anonymous()],
    ['an account with no role', WHO.noRole()],
    ['a trusted account', WHO.trusted()],
  ])('is not offered to %s, even where the host switched publishing on', async (_name, who) => {
    renderEditor(who, { worlds: listed({ publish: PUBLISH_ON }) });
    await screen.findByRole('group', { name: 'Account' });
    expect(offered()).toBeNull();
  });

  it('is offered to a builder where the host switched publishing on, and to a manager', async () => {
    renderEditor(WHO.builder(), { worlds: listed({ publish: PUBLISH_ON }) });
    expect(await screen.findByRole('button', { name: /^Publish…/ })).toBeTruthy();
  });

  it('is offered to a manager too', async () => {
    renderEditor(WHO.manager(), { worlds: listed({ publish: PUBLISH_ON }) });
    expect(await screen.findByRole('button', { name: /^Publish…/ })).toBeTruthy();
  });

  it('is not offered when the host did not switch publishing on, or the list says nothing about it (an older server)', async () => {
    renderEditor(WHO.builder(), { worlds: listed({ publish: { ...PUBLISH_ON, enabled: false } }) });
    await screen.findByRole('group', { name: 'Account' });
    expect(offered()).toBeNull();
  });

  it('is not offered for a world with no publish block (the Simulacrum, or an older server)', async () => {
    renderEditor(WHO.builder(), { worlds: listed({}) });
    await screen.findByRole('group', { name: 'Account' });
    expect(offered()).toBeNull();
    const client = scriptedClient({ who: WHO.builder() });
    renderEditor(WHO.builder(), { client, world: 'sandbox', worlds: client.listed });
    expect(screen.queryAllByRole('button', { name: /^Publish…/ })).toHaveLength(0);
  });

  it('says which revision was published, and the button says why it is closed when that is the saved one', async () => {
    renderEditor(WHO.builder(), { worlds: listed({ publish: { enabled: true, publishedRevision: 3, versionId: '0123456789abcdef', publishedAt: '2026-12-26T09:00:00.000Z' } }) });
    expect(await screen.findByText('Published r3')).toBeTruthy();
    const button = screen.getByRole('button', { name: /^Publish…/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe('Revision 3 is already published.');
  });

  it('says nothing of a marker for a world never published, and offers the button open', async () => {
    renderEditor(WHO.builder(), { worlds: listed({ publish: PUBLISH_ON }) });
    const button = (await screen.findByRole('button', { name: /^Publish…/ })) as HTMLButtonElement;
    expect(screen.queryByText(/^Published r/)).toBeNull();
    expect(button.disabled).toBe(false);
    expect(button.title).toMatch(/web game client and the mobile client/);
  });
});

describe('the warning about the published folder (E19, E20)', () => {
  const withFolder = (state: string) => listed({ publish: { ...PUBLISH_ON, folder: { state: state as never, versionId: 'aaaaaaaaaaaaaaaa', publishedAt: '2026-12-26' } } });
  const NEWER = 'The published map is newer than this copy, so publishing would replace newer data. A manager has to use Replace from source… first.';

  it('is shown next to the closed Publish button, and the button gives the same reason', async () => {
    renderEditor(WHO.builder(), { worlds: withFolder('newer') });
    expect((await screen.findByText(NEWER)).getAttribute('role')).toBe('status');
    const button = screen.getByRole('button', { name: /^Publish…/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe(NEWER);
  });

  it('is not shown while the folder is current or empty', async () => {
    renderEditor(WHO.builder(), { worlds: withFolder('current') });
    await screen.findByRole('button', { name: /^Publish…/ });
    expect(screen.queryByText(/published map is newer|has not been checked|cannot be read/)).toBeNull();
  });

  it('is not shown to an account that cannot publish', async () => {
    renderEditor(WHO.trusted(), { worlds: withFolder('newer') });
    await screen.findByRole('group', { name: 'Arrange' });
    expect(screen.queryByText(NEWER)).toBeNull();
  });
});
