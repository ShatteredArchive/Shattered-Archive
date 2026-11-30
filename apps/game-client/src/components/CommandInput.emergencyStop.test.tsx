// The command bar and the emergency stop together: typing the binding in the real input brings up the stopped bar above it,
// and Resume takes it away.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { onEmergencyStop, resetEmergencyStopForTests } from '../features/emergencyStop/emergencyStop';
import { CommandInput } from './CommandInput';

const sent: string[] = [];

jest.mock('../features/userScripts/runtimeSingleton', () => ({
  RuntimeSingleton: {
    Runtime: {
      executeAlias: (line: string) => sent.push(line),
      cancelDoAfterTimers: () => {},
    },
  },
}));

beforeEach(() => {
  sent.length = 0;
  window.localStorage.clear();
  resetEmergencyStopForTests();
});

async function typeAndEnter(text: string) {
  const input = screen.getByPlaceholderText('Type commands…');
  fireEvent.change(input, { target: { value: text } });
  await act(async () => {
    fireEvent.keyDown(input, { key: 'Enter' });
  });
  return input;
}

it('shows the stopped bar above the input after the binding stops something, until Resume', async () => {
  onEmergencyStop('job', () => 'Autopilot');
  render(<CommandInput sendRaw={() => {}} isConnected />);
  expect(screen.queryByRole('status')).toBeNull();

  const input = await typeAndEnter('~~recall');

  expect(sent).toEqual(['~', 'recall']);
  const bar = screen.getByRole('status');
  expect(bar.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Resume automation' }));
  expect(screen.queryByRole('status')).toBeNull();
});

it('shows no bar when nothing was running: the line was only a clear', async () => {
  render(<CommandInput sendRaw={() => {}} isConnected />);

  await typeAndEnter('~~');

  expect(sent).toEqual(['~']);
  expect(screen.queryByRole('status')).toBeNull();
});
