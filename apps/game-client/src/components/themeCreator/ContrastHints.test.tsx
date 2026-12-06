import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ContrastHints, ContrastSummary } from './ContrastHints';
import type { ContrastRow } from '../../features/hudLayout/themeContrast';

const row = (name: string, ratio: number, floor: number): ContrastRow => ({ name, keys: ['ui.text'], ratio, floor });

describe('ContrastHints', () => {
  it('renders nothing when the token has no warning', () => {
    const { container } = render(<ContrastHints warnings={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists each warning with the ratio to two decimals and the floor it needs', () => {
    render(<ContrastHints warnings={[row('text on surface1', 3.456, 4.5), row('accent on bg', 2, 3)]} />);
    const list = screen.getByRole('list', { name: 'Contrast warnings' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['text on surface1: 3.46 (needs 4.5)', 'accent on bg: 2.00 (needs 3)']);
  });
});

describe('ContrastSummary', () => {
  it('says there are no warnings for zero', () => {
    render(<ContrastSummary count={0} />);
    expect(screen.getByRole('status')).toHaveTextContent('No contrast warnings');
  });

  it('is singular for one warning and plural for more, and says the theme can still be saved', () => {
    const { rerender } = render(<ContrastSummary count={1} />);
    expect(screen.getByRole('status')).toHaveTextContent('1 contrast warning — you can still save');
    rerender(<ContrastSummary count={3} />);
    expect(screen.getByRole('status')).toHaveTextContent('3 contrast warnings — you can still save');
  });
});
