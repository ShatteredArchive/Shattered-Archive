import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import PickerDropdown from './PickerDropdown';

const mount = () =>
  render(
    <div>
      <button type="button">Outside</button>
      <PickerDropdown summary="Pick things (2 picked)" label="Things">
        <label>
          <input type="checkbox" /> Thing one
        </label>
      </PickerDropdown>
    </div>,
  );

describe('PickerDropdown', () => {
  it('shows only its button until it is opened', () => {
    mount();
    const button = screen.getByRole('button', { name: /Pick things \(2 picked\)/ });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('checkbox', { name: 'Thing one' })).toBeNull();
  });

  it('drops the list down on the button, and takes it back on the button again', () => {
    mount();
    const button = screen.getByRole('button', { name: /Pick things/ });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('region', { name: 'Things picker' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Thing one' })).toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.queryByRole('checkbox', { name: 'Thing one' })).toBeNull();
  });

  it('closes on a press outside it, and stays open for a press inside it', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Pick things/ }));
    fireEvent.pointerDown(screen.getByRole('checkbox', { name: 'Thing one' }));
    expect(screen.getByRole('checkbox', { name: 'Thing one' })).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('checkbox', { name: 'Thing one' })).toBeNull();
  });

  it('does nothing for a press outside while it is closed', () => {
    mount();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.getByRole('button', { name: /Pick things/ })).toHaveAttribute('aria-expanded', 'false');
  });

  it('can be opened again after a press outside closed it', () => {
    mount();
    const button = screen.getByRole('button', { name: /Pick things/ });
    fireEvent.click(button);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    fireEvent.click(button);
    expect(screen.getByRole('checkbox', { name: 'Thing one' })).toBeInTheDocument();
  });

  it('names its panel after the label, so a screen reader announces what was pulled down', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Pick things/ }));
    expect(screen.getByRole('region', { name: 'Things picker' })).toContainElement(
      screen.getByRole('checkbox', { name: 'Thing one' }),
    );
  });
});
