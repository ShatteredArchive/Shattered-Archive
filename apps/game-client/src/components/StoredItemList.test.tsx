import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { StoredItemList, StoredNotice, type StoredItem, type StoredItemListProps } from './StoredItemList';

const ITEMS: StoredItem[] = [
  { id: 'a', title: 'boop.wav', meta: '12 KB · 16 Dec', badge: { text: 'In use', tone: 'ok' } },
  { id: 'b', title: 'ding.mp3', meta: '3 KB · 15 Dec' },
];

function setup(overrides: Partial<StoredItemListProps> = {}) {
  const props: StoredItemListProps = {
    items: ITEMS,
    listLabel: 'Stored sounds',
    labels: {
      play: (i) => `Play ${i.title}`,
      download: (i) => `Download ${i.title}`,
      delete: (i) => `Delete ${i.title}`,
      confirmDelete: (i) => `Confirm delete of ${i.title}`,
    },
    onDownload: jest.fn(),
    onDelete: jest.fn(),
    needsConfirm: () => true,
    ...overrides,
  };
  render(<StoredItemList {...props} />);
  return props;
}

const rows = () => within(screen.getByRole('list', { name: 'Stored sounds' })).getAllByRole('listitem');

describe('StoredItemList', () => {
  it('shows each row with its title, meta line and badge', () => {
    setup();
    const [first, second] = rows();
    expect(within(first).getByText('boop.wav')).toBeInTheDocument();
    expect(within(first).getByText('12 KB · 16 Dec')).toBeInTheDocument();
    expect(within(first).getByText('In use')).toBeInTheDocument();
    expect(within(second).queryByText('In use')).toBeNull();
  });

  it('has a Play button only when a play action is given', () => {
    setup({ onPlay: undefined });
    expect(screen.queryByRole('button', { name: /^Play/ })).toBeNull();
  });

  it('calls Play and Download with the row of the button that was pressed', () => {
    const onPlay = jest.fn();
    const props = setup({ onPlay });
    fireEvent.click(screen.getByRole('button', { name: 'Play ding.mp3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download boop.wav' }));
    expect(onPlay).toHaveBeenCalledWith(ITEMS[1]);
    expect(props.onDownload).toHaveBeenCalledWith(ITEMS[0]);
  });

  it('asks before deleting when the row needs a confirm, and Cancel puts Delete back without deleting', () => {
    const props = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Delete boop.wav' }));
    expect(props.onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Confirm delete of boop.wav' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: /^Confirm delete/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete boop.wav' })).toBeInTheDocument();
    expect(props.onDelete).not.toHaveBeenCalled();
  });

  it('deletes only after Confirm delete, and only that row', () => {
    const props = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Delete ding.mp3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete of ding.mp3' }));
    expect(props.onDelete).toHaveBeenCalledTimes(1);
    expect(props.onDelete).toHaveBeenCalledWith(ITEMS[1]);
    expect(screen.queryByRole('button', { name: /^Confirm delete/ })).toBeNull();
  });

  it('moves the question to the row last clicked', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Delete boop.wav' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete ding.mp3' }));
    expect(screen.queryByRole('button', { name: 'Confirm delete of boop.wav' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm delete of ding.mp3' })).toBeInTheDocument();
  });

  it('passes the click straight to onDelete for a row that needs no question (the window refuses or acts)', () => {
    const props = setup({ needsConfirm: (item) => item.id !== 'a' });
    fireEvent.click(screen.getByRole('button', { name: 'Delete boop.wav' }));
    expect(props.onDelete).toHaveBeenCalledWith(ITEMS[0]);
    expect(screen.queryByRole('button', { name: /^Confirm delete/ })).toBeNull();
  });

  it('reports activity on every button except Cancel', () => {
    const onActivity = jest.fn();
    setup({ onActivity, onPlay: jest.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'Play boop.wav' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download boop.wav' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete boop.wav' }));
    expect(onActivity).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onActivity).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole('button', { name: 'Delete boop.wav' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete of boop.wav' }));
    expect(onActivity).toHaveBeenCalledTimes(5);
  });

  it('keeps two files with the same name as two rows (E14)', () => {
    setup({
      items: [
        { id: 'x1', title: 'same.wav', meta: '1 KB · 1 Dec' },
        { id: 'x2', title: 'same.wav', meta: '2 KB · 2 Dec' },
      ],
    });
    expect(rows()).toHaveLength(2);
    fireEvent.click(within(rows()[1]).getByRole('button', { name: 'Delete same.wav' }));
    expect(within(rows()[1]).getByRole('button', { name: 'Confirm delete of same.wav' })).toBeInTheDocument();
    expect(within(rows()[0]).queryByRole('button', { name: /^Confirm delete/ })).toBeNull();
  });

  it('shows a name with markup characters as text (E19)', () => {
    setup({ items: [{ id: 'm', title: '<b>loud</b>.wav', meta: 'm' }] });
    expect(screen.getByText('<b>loud</b>.wav')).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });
});

describe('StoredNotice', () => {
  it('is announced as an alert with its text', () => {
    render(<StoredNotice>That file is in use.</StoredNotice>);
    expect(screen.getByRole('alert')).toHaveTextContent('That file is in use.');
  });
});
