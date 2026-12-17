import '@testing-library/jest-dom';
import React from 'react';
import { render } from '@testing-library/react';
import { StorageUsage } from './StorageUsage';

const NOUN = ['session', 'sessions'] as const;

describe('StorageUsage', () => {
  it('says how much is stored here and, when the browser gives an estimate, how much it has used (E11)', () => {
    const { container } = render(
      <StorageUsage totalBytes={1536} count={3} noun={NOUN} estimate={{ usage: 5 * 1024 ** 2, quota: 100 * 1024 ** 2 }} />,
    );
    expect(container).toHaveTextContent(
      'Stored here: 1.5 KB in 3 sessions. This browser has used 5 MB of about 100 MB for this site.',
    );
  });

  it('leaves the browser sentence out when there is no estimate (E11)', () => {
    const { container } = render(<StorageUsage totalBytes={0} count={2} noun={NOUN} />);
    expect(container).toHaveTextContent(/^Stored here: 0 B in 2 sessions\.$/);
  });

  it('uses the singular for exactly one', () => {
    const { container } = render(<StorageUsage totalBytes={2048} count={1} noun={['file', 'files']} />);
    expect(container).toHaveTextContent('Stored here: 2 KB in 1 file.');
  });

  it('uses the plural for none', () => {
    const { container } = render(<StorageUsage totalBytes={0} count={0} noun={['file', 'files']} />);
    expect(container).toHaveTextContent('Stored here: 0 B in 0 files.');
  });
});
