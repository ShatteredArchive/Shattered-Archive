import { fireEvent, render, screen } from '@testing-library/react';

import MapLayoutBar, { type MapEditControls } from './MapLayoutBar.js';

const base = {
  choice: 'mine' as const,
  onChoice: () => undefined,
  layoutLocked: false,
  sharedRev: null,
  personalRev: null,
  personalReason: null,
  loadError: null,
  exportBlockedReason: null,
  onExport: () => undefined,
};

const edit = (over: Partial<MapEditControls> = {}): MapEditControls => ({
  tool: 'connect',
  onTool: () => undefined,
  moveBlockedReason: null,
  snap: true,
  onSnap: () => undefined,
  resetBlockedReason: null,
  onReset: () => undefined,
  addRoomBlockedReason: null,
  onAddRoom: () => undefined,
  saveSharedBlockedReason: null,
  onSaveShared: () => undefined,
  importBlockedReason: null,
  onImport: () => undefined,
  ...over,
});

describe('MapLayoutBar', () => {
  it('offers Mine, Shared and Seed with the current choice selected', () => {
    render(<MapLayoutBar {...base} choice="shared" />);
    const select = screen.getByRole('combobox', { name: 'Layout' }) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['mine', 'shared', 'seed']);
    expect(select.value).toBe('shared');
  });

  it('reports the picked choice', () => {
    const onChoice = jest.fn();
    render(<MapLayoutBar {...base} onChoice={onChoice} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Layout' }), { target: { value: 'seed' } });
    expect(onChoice).toHaveBeenCalledWith('seed');
  });

  it('locks the Layout choice while moves are staged, and says why', () => {
    render(<MapLayoutBar {...base} layoutLocked />);
    const select = screen.getByRole('combobox', { name: 'Layout' }) as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(select.title).toBe('Save or discard your staged room moves before changing the layout');
  });

  it.each([
    [{ sharedRev: null, personalRev: null }, 'no shared layout · no personal layout yet'],
    [{ sharedRev: 4, personalRev: 2 }, 'shared v4 · personal v2'],
    [
      { sharedRev: 4, personalRev: undefined, personalReason: 'a local key has no account' },
      'shared v4 · no personal layout: a local key has no account',
    ],
    [
      { sharedRev: null, personalRev: undefined, personalReason: null },
      'no shared layout · no personal layout: unavailable',
    ],
  ])('describes the layers %j', (props, text) => {
    render(<MapLayoutBar {...base} {...props} />);
    expect(screen.getByRole('status').textContent).toBe(text);
  });

  it('replaces the layer note with a warning when the layouts could not be read', () => {
    render(<MapLayoutBar {...base} loadError="boom" />);
    const note = screen.getByRole('status');
    expect(note.textContent).toBe('Saved layouts could not be read (boom); showing the generated layout');
    expect(note.className).toContain('mb-map-layout-note--warn');
  });

  describe('Export layout', () => {
    it('is there in view mode and asks the page to export', () => {
      const onExport = jest.fn();
      render(<MapLayoutBar {...base} onExport={onExport} />);
      fireEvent.click(screen.getByRole('button', { name: 'Export layout' }));
      expect(onExport).toHaveBeenCalledTimes(1);
    });

    it('is off with the reason when there is nothing to export', () => {
      render(<MapLayoutBar {...base} exportBlockedReason="There are no rooms to export" />);
      const button = screen.getByRole('button', { name: 'Export layout' }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect(button.title).toBe('There are no rooms to export');
    });
  });

  describe('edit controls', () => {
    it('Save to shared asks the page to save, and is off with the reason when it cannot', () => {
      const onSaveShared = jest.fn();
      const { rerender } = render(<MapLayoutBar {...base} edit={edit({ onSaveShared })} />);
      fireEvent.click(screen.getByRole('button', { name: 'Save to shared' }));
      expect(onSaveShared).toHaveBeenCalledTimes(1);
      rerender(
        <MapLayoutBar {...base} edit={edit({ saveSharedBlockedReason: 'Disk writes are disabled on this server' })} />,
      );
      const button = screen.getByRole('button', { name: 'Save to shared' }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect(button.title).toBe('Disk writes are disabled on this server');
    });

    it('Import layout hands the picked file to the page and lets the same file be picked again', () => {
      const onImport = jest.fn();
      render(<MapLayoutBar {...base} edit={edit({ onImport })} />);
      const input = screen.getByLabelText('Import layout file') as HTMLInputElement;
      const file = new File(['{}'], 'tiny.layout.json', { type: 'application/json' });
      fireEvent.change(input, { target: { files: [file] } });
      expect(onImport).toHaveBeenCalledWith(file);
      expect(input.value).toBe('');
    });

    it('Import layout ignores a cancelled pick', () => {
      const onImport = jest.fn();
      render(<MapLayoutBar {...base} edit={edit({ onImport })} />);
      fireEvent.change(screen.getByLabelText('Import layout file'), { target: { files: [] } });
      expect(onImport).not.toHaveBeenCalled();
    });

    it('Import layout is off with the reason while moving is not possible', () => {
      render(
        <MapLayoutBar {...base} edit={edit({ importBlockedReason: 'Switch the Layout to Mine to move rooms' })} />,
      );
      expect((screen.getByLabelText('Import layout file') as HTMLInputElement).disabled).toBe(true);
      expect(screen.getByText('Import layout…').closest('label')?.title).toBe(
        'Switch the Layout to Mine to move rooms',
      );
    });

    it('are absent in view mode', () => {
      render(<MapLayoutBar {...base} />);
      expect(screen.queryByRole('radiogroup', { name: 'Tool' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Reset my layout' })).toBeNull();
    });

    it('offer + Add room, which asks the page to add one, and turn it off with the reason while the area loads', () => {
      const onAddRoom = jest.fn();
      const { rerender } = render(<MapLayoutBar {...base} edit={edit({ onAddRoom })} />);
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      expect(onAddRoom).toHaveBeenCalledTimes(1);
      rerender(<MapLayoutBar {...base} edit={edit({ addRoomBlockedReason: 'The area is still loading' })} />);
      const add = screen.getByRole('button', { name: '+ Add room' }) as HTMLButtonElement;
      expect(add.disabled).toBe(true);
      expect(add.title).toBe('The area is still loading');
    });

    it('show the Tool radios with the current tool checked and report a change', () => {
      const onTool = jest.fn();
      render(<MapLayoutBar {...base} edit={edit({ onTool })} />);
      const group = screen.getByRole('radiogroup', { name: 'Tool' });
      expect((screen.getByRole('radio', { name: 'Connect' }) as HTMLInputElement).checked).toBe(true);
      expect((screen.getByRole('radio', { name: 'Move' }) as HTMLInputElement).checked).toBe(false);
      expect(group).toBeTruthy();
      fireEvent.click(screen.getByRole('radio', { name: 'Move' }));
      expect(onTool).toHaveBeenCalledWith('move');
      fireEvent.click(screen.getByRole('radio', { name: 'Connect' }));
    });

    it('turn Move off with the reason when moving is not possible', () => {
      render(<MapLayoutBar {...base} edit={edit({ moveBlockedReason: 'Switch the Layout to Mine to move rooms' })} />);
      const move = screen.getByRole('radio', { name: 'Move' }) as HTMLInputElement;
      expect(move.disabled).toBe(true);
      expect(move.closest('label')?.title).toBe('Switch the Layout to Mine to move rooms');
    });

    it('offer Snap to grid only with the Move tool, and report the switch', () => {
      const onSnap = jest.fn();
      const { rerender } = render(<MapLayoutBar {...base} edit={edit({ tool: 'connect' })} />);
      expect(screen.queryByRole('checkbox', { name: 'Snap to grid' })).toBeNull();
      rerender(<MapLayoutBar {...base} edit={edit({ tool: 'move', snap: true, onSnap })} />);
      const snap = screen.getByRole('checkbox', { name: 'Snap to grid' }) as HTMLInputElement;
      expect(snap.checked).toBe(true);
      fireEvent.click(snap);
      expect(onSnap).toHaveBeenCalledWith(false);
    });

    it('offer Reset my layout only when a personal layout is saved, and it asks the page to reset', () => {
      const onReset = jest.fn();
      const { rerender } = render(<MapLayoutBar {...base} personalRev={null} edit={edit({ onReset })} />);
      expect(screen.queryByRole('button', { name: 'Reset my layout' })).toBeNull();
      rerender(<MapLayoutBar {...base} personalRev={undefined} edit={edit({ onReset })} />);
      expect(screen.queryByRole('button', { name: 'Reset my layout' })).toBeNull();
      rerender(<MapLayoutBar {...base} personalRev={3} edit={edit({ onReset })} />);
      fireEvent.click(screen.getByRole('button', { name: 'Reset my layout' }));
      expect(onReset).toHaveBeenCalledTimes(1);
    });

    it('turn Reset my layout off with the reason when writes are disabled', () => {
      render(
        <MapLayoutBar
          {...base}
          personalRev={3}
          edit={edit({ resetBlockedReason: 'Disk writes are disabled on this server' })}
        />,
      );
      const reset = screen.getByRole('button', { name: 'Reset my layout' }) as HTMLButtonElement;
      expect(reset.disabled).toBe(true);
      expect(reset.title).toBe('Disk writes are disabled on this server');
    });
  });
});
