import { fireEvent, render, screen } from '@testing-library/react';
import PanZoomButtons, { type PanZoomButtonsProps } from './PanZoomButtons';

function show(props: Partial<PanZoomButtonsProps> = {}) {
  const handlers = { onZoomIn: jest.fn(), onZoomOut: jest.fn(), onFit: jest.fn() };
  render(<PanZoomButtons canZoomIn canZoomOut {...handlers} {...props} />);
  return handlers;
}

describe('PanZoomButtons', () => {
  it('names its three buttons for the picture, so they are not taken for the zoom between levels (E40)', () => {
    show();
    expect(screen.getByRole('group', { name: 'Picture zoom' })).toBeTruthy();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Zoom the picture in', 'Zoom the picture out', 'Fit the picture']);
  });

  it('calls the matching handler for each button', () => {
    const { onZoomIn, onZoomOut, onFit } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom the picture in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom the picture out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fit the picture' }));
    expect([onZoomIn, onZoomOut, onFit].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('disables a zoom button at its limit and calls nothing from it; Fit is always available (E12)', () => {
    const { onZoomIn, onZoomOut } = show({ canZoomIn: false });
    const zoomIn = screen.getByRole('button', { name: 'Zoom the picture in' }) as HTMLButtonElement;
    expect(zoomIn.disabled).toBe(true);
    fireEvent.click(zoomIn);
    expect(onZoomIn).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Zoom the picture out' }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: 'Fit the picture' }) as HTMLButtonElement).disabled).toBe(false);
    expect(onZoomOut).not.toHaveBeenCalled();
  });

  it('disables zoom out at its own limit', () => {
    show({ canZoomOut: false });
    expect((screen.getByRole('button', { name: 'Zoom the picture out' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Zoom the picture in' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
