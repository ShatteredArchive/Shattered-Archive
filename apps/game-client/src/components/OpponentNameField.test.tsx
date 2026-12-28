import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import OpponentNameField from './OpponentNameField';

// Every name here is invented.
const settle = async () => act(async () => { await Promise.resolve(); });

function open(suggest = jest.fn(async (_prefix: string, _signal: AbortSignal) => ['Testvorn', 'Teskin'])) {
  const onPick = jest.fn();
  const submit = jest.fn((event: React.FormEvent) => event.preventDefault());
  const Host = () => {
    const [value, setValue] = React.useState('');
    return (
      <form onSubmit={submit}>
        <OpponentNameField value={value} onChange={setValue} onPick={onPick} suggest={suggest} inputRef={null} />
      </form>
    );
  };
  render(<Host />);
  return { onPick, suggest, field: screen.getByRole('combobox', { name: 'Character name' }) as HTMLInputElement };
}

const type = async (field: HTMLInputElement, value: string) => {
  fireEvent.change(field, { target: { value } });
  await settle();
};
const options = () => screen.queryAllByRole('option').map((option) => option.textContent);

it('offers names from the second letter and keeps any text typed', async () => {
  const { field, suggest } = open();
  await type(field, 'T');
  expect(suggest).not.toHaveBeenCalled();
  await type(field, 'Te');
  expect(options()).toEqual(['Testvorn', 'Teskin']);
  expect(field).toHaveAttribute('aria-expanded', 'true');
  await type(field, 'Telse');
  expect(field.value).toBe('Telse');
});

it('walks the list with the arrows, back to the typed text at either end, and takes a name with Enter', async () => {
  const { field, onPick } = open();
  await type(field, 'Te');
  const selected = () => screen.queryByRole('option', { selected: true })?.textContent;
  fireEvent.keyDown(field, { key: 'ArrowDown' });
  expect(selected()).toBe('Testvorn');
  expect(field.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { selected: true }).id);
  fireEvent.keyDown(field, { key: 'ArrowUp' });
  expect(selected()).toBeUndefined();
  fireEvent.keyDown(field, { key: 'ArrowUp' });
  expect(selected()).toBe('Teskin');
  expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(false); // the form must not also send what was typed
  expect(onPick).toHaveBeenCalledWith('Teskin');
  expect(options()).toEqual([]);
});

it('leaves Enter to the form when nothing is highlighted', async () => {
  const { field, onPick } = open();
  await type(field, 'Te');
  expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(true);
  expect(onPick).not.toHaveBeenCalled();
  expect(options()).toEqual([]);
});

it('closes on Escape, using up the key so the window stays, and on leaving the box', async () => {
  const { field } = open();
  await type(field, 'Te');
  expect(fireEvent.keyDown(field, { key: 'Escape' })).toBe(false);
  expect(options()).toEqual([]);
  expect(fireEvent.keyDown(field, { key: 'Escape' })).toBe(true);
  await type(field, 'Tes');
  fireEvent.blur(field);
  expect(options()).toEqual([]);
});

it('takes a name pressed with the mouse', async () => {
  const { field, onPick } = open();
  await type(field, 'Te');
  fireEvent.mouseDown(screen.getByRole('option', { name: 'Testvorn' }));
  expect(onPick).toHaveBeenCalledWith('Testvorn');
});

it('shows nothing when the service does not answer, and ignores a late answer to older text', async () => {
  const late: ((names: string[]) => void)[] = [];
  const suggest = jest.fn((_prefix: string, _signal: AbortSignal) => new Promise<string[]>((resolve) => late.push(resolve)));
  const { field } = open(suggest);
  await type(field, 'Te');
  await type(field, 'Tes');
  await act(async () => late[0](['Teold']));
  expect(options()).toEqual([]);
  suggest.mockImplementationOnce(async () => Promise.reject(new Error('down')));
  await type(field, 'Test');
  expect(options()).toEqual([]);
});

it("draws the list on the page under the box, so the window around it does not grow", async () => {
  const { field } = open();
  field.parentElement!.getBoundingClientRect = () => ({ left: 40, bottom: 90, width: 300 }) as DOMRect;
  await type(field, "Te");
  const list = screen.getByRole("listbox");
  expect(list.parentElement).toBe(document.body);
  expect(list).toHaveStyle({ left: "40px", top: "92px", width: "300px" });
});
