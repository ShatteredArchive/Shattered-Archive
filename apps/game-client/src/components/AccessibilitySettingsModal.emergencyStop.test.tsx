import { fireEvent, render, screen } from '@testing-library/react';
import { getAccessibilitySettings } from '../features/accessibility/accessibility-settings-store';
import { AccessibilitySettingsModal } from './AccessibilitySettingsModal';

const KEY = 'shatteredarchive.accessibility.settings.v1';

beforeEach(() => window.localStorage.clear());

function open() {
  const onClose = jest.fn();
  render(<AccessibilitySettingsModal isOpen onClose={onClose} />);
  fireEvent.click(screen.getByRole('button', { name: 'Command input' }));
  const input = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;
  const set = (label: RegExp, value: string) => fireEvent.change(input(label), { target: { value } });
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  return { input, set, save, onClose };
}

it('shows the binding, with no warning for the default beside the default keys', () => {
  const t = open();

  expect(t.input(/Emergency stop/).value).toBe('~~');
  expect(t.input(/Emergency stop/).maxLength).toBe(16);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('saves a changed binding', () => {
  const t = open();

  t.set(/Emergency stop/, '!stop');
  t.save();

  expect(getAccessibilitySettings().emergencyStopKey).toBe('!stop');
  expect(t.onClose).toHaveBeenCalled();
});

it('does not store the binding when saved unchanged', () => {
  const t = open();

  t.save();

  expect(JSON.parse(window.localStorage.getItem(KEY)!)).not.toHaveProperty('emergencyStopKey');
});

it('stays editable with local prefixes turned off', () => {
  const t = open();

  fireEvent.click(screen.getByLabelText(/Enable local prefix commands/));

  expect(t.input(/Clear-stack key/).disabled).toBe(true);
  expect(t.input(/Emergency stop/).disabled).toBe(false);
});

it.each([
  ['~', 'clear-stack key'],
  [';', 'command split character'],
  ['#', 'speedwalk prefix'],
  ['&', 'repeat-chain prefix'],
])('warns when the binding "%s" would swallow the %s (E4)', (binding, name) => {
  const t = open();

  t.set(/Emergency stop/, binding);

  expect(screen.getByRole('alert').textContent).toContain(name);
});

it('warns when another key is changed to the start of the binding, and not for an emptied binding', () => {
  const t = open();

  t.set(/Emergency stop/, '!');
  t.set(/Speedwalk prefix/, '!');
  expect(screen.getByRole('alert').textContent).toContain('speedwalk prefix');

  t.set(/Emergency stop/, '');
  expect(screen.queryByRole('alert')).toBeNull();
});
