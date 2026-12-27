import { render, screen } from '@testing-library/react';
import App from './App';

/** The Mapper is the neutral app only: the classic editor's addresses (#/legacy and its views) open the same page. */

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  window.location.hash = '';
});

describe('App routes', () => {
  it.each(['', '#/', '#/legacy', '#/map/area/a-fields', '#/render/room/r1', '#/anything-else'])('address "%s" shows the Mapper', (hash) => {
    window.location.hash = hash;
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Shattered Maps' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'The audited file is empty' })).toBeTruthy();
    expect(screen.queryByText(/Loading the classic editor/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Classic editor' })).toBeNull();
  });

  it('offers a classic document that is still in the browser, whichever address was opened', () => {
    localStorage.setItem('dslmapper.autosave', '{"version":1}');
    window.location.hash = '#/legacy';
    render(<App />);
    expect(screen.getByRole('button', { name: 'Download my old classic document' })).toBeTruthy();
  });
});
