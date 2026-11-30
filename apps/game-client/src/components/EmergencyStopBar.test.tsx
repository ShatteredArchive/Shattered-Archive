import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  engageEmergencyStop,
  isEmergencyStopHeld,
  onEmergencyStop,
  resetEmergencyStopForTests,
} from '../features/emergencyStop/emergencyStop';
import { EmergencyStopBar } from './EmergencyStopBar';

let stopper: jest.Mock;

beforeEach(() => {
  resetEmergencyStopForTests();
  stopper = jest.fn(() => 'Autopilot');
  onEmergencyStop('x', stopper);
});

it('shows nothing until a stop ends something, then says automation is stopped', () => {
  render(<EmergencyStopBar />);
  expect(screen.queryByRole('status')).toBeNull();

  act(() => {
    engageEmergencyStop();
  });

  expect(screen.getByRole('status').textContent).toContain('Automation stopped. Triggers and timers still run.');
});

it('stays away when nothing was running (E10)', () => {
  stopper.mockReturnValue(undefined);
  render(<EmergencyStopBar />);

  act(() => {
    engageEmergencyStop();
  });

  expect(screen.queryByRole('status')).toBeNull();
});

it('is shown on mount when the stop already holds', () => {
  engageEmergencyStop();

  render(<EmergencyStopBar />);

  expect(screen.getByRole('button', { name: 'Resume automation' })).toBeTruthy();
});

it('resumes on its button, goes away, and runs no stopper again (E13)', () => {
  engageEmergencyStop();
  render(<EmergencyStopBar />);

  fireEvent.click(screen.getByRole('button', { name: 'Resume automation' }));

  expect(isEmergencyStopHeld()).toBe(false);
  expect(screen.queryByRole('status')).toBeNull();
  expect(stopper).toHaveBeenCalledTimes(1);
});

it('does not take the focus from the command input when pressed', () => {
  engageEmergencyStop();
  render(<EmergencyStopBar />);

  const kept = fireEvent.mouseDown(screen.getByRole('button', { name: 'Resume automation' }));

  expect(kept).toBe(false); // default prevented
});
