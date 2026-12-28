import { fireEvent, render, screen } from '@testing-library/react';
import { downloadText } from '../fileio';
import { LEGACY_DISMISSED_KEY, LEGACY_KEY } from '../legacyNotice';
import LegacyNotice from './LegacyNotice';

jest.mock('../fileio', () => ({ downloadText: jest.fn() }));

const OLD_DOCUMENT = JSON.stringify({ version: 1, name: 'My old map', rooms: [{ id: 'r1', title: 'Gate' }] });

beforeEach(() => {
  localStorage.clear();
  (downloadText as jest.Mock).mockClear();
});
afterEach(() => jest.restoreAllMocks());

describe('LegacyNotice', () => {
  it('shows nothing when the classic editor never saved a document', () => {
    const { container } = render(<LegacyNotice />);
    expect(container.firstChild).toBeNull();
  });

  it('says the classic editor is retired and offers the saved document', () => {
    localStorage.setItem(LEGACY_KEY, OLD_DOCUMENT);
    render(<LegacyNotice />);
    expect(screen.getByRole('status').textContent).toContain('classic editor has been retired');
    expect(screen.getByRole('button', { name: 'Download my old classic document' })).toBeTruthy();
  });

  it('downloads the stored text exactly, under a dated file name, and does not delete it (E23)', () => {
    localStorage.setItem(LEGACY_KEY, OLD_DOCUMENT);
    render(<LegacyNotice />);
    fireEvent.click(screen.getByRole('button', { name: 'Download my old classic document' }));
    expect(downloadText).toHaveBeenCalledTimes(1);
    const [name, text] = (downloadText as jest.Mock).mock.calls[0] as [string, string];
    expect(name).toMatch(/^classic-map-document-\d{4}-\d{2}-\d{2}\.json$/);
    expect(text).toBe(OLD_DOCUMENT);
    expect(localStorage.getItem(LEGACY_KEY)).toBe(OLD_DOCUMENT);
  });

  it('dismisses, remembers it for the next visit, and still leaves the document in place (E23)', () => {
    localStorage.setItem(LEGACY_KEY, OLD_DOCUMENT);
    const { container, unmount } = render(<LegacyNotice />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(container.firstChild).toBeNull();
    expect(localStorage.getItem(LEGACY_DISMISSED_KEY)).toBe('1');
    expect(localStorage.getItem(LEGACY_KEY)).toBe(OLD_DOCUMENT);
    unmount();
    const again = render(<LegacyNotice />);
    expect(again.container.firstChild).toBeNull();
  });

  it('does not download when the document has gone since the page loaded', () => {
    localStorage.setItem(LEGACY_KEY, OLD_DOCUMENT);
    render(<LegacyNotice />);
    localStorage.removeItem(LEGACY_KEY);
    fireEvent.click(screen.getByRole('button', { name: 'Download my old classic document' }));
    expect(downloadText).not.toHaveBeenCalled();
  });

  it('shows nothing, and does not crash, when the browser refuses storage', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { container } = render(<LegacyNotice />);
    expect(container.firstChild).toBeNull();
  });
});
