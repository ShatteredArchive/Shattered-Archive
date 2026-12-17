import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { contrastWarnings } from '../../features/hudLayout/themeContrast';
import { getTokenValue, setTokenValue } from '../../features/hudLayout/themeEditorModel';
import { getPalette, type ThemePalette } from '../../features/hudLayout/themePalettes';
import { TokenEditor } from './TokenEditor';

const clone = (id: string): ThemePalette => JSON.parse(JSON.stringify(getPalette(id)));

function setup(palette = clone('level-9'), over: Partial<React.ComponentProps<typeof TokenEditor>> = {}) {
  const onChange = jest.fn();
  const props = {
    palette,
    baseline: clone('level-9'),
    warnings: [] as ReturnType<typeof contrastWarnings>,
    onChange,
    canUndo: false,
    canRedo: false,
    onUndo: jest.fn(),
    onRedo: jest.fn(),
    ...over,
  };
  const view = render(<TokenEditor {...props} />);
  return { onChange, props, ...view };
}

const hexField = (label: string) => screen.getByLabelText(`${label} value`) as HTMLInputElement;

describe('TokenEditor', () => {
  it('groups every colour: Surfaces, Text, Borders, Accents and states, Shade tint and scheme, Game screen, Terminal', () => {
    setup();
    const titles = Array.from(document.querySelectorAll('legend')).map((l) => l.textContent);
    expect(titles).toEqual(['Surfaces', 'Text', 'Borders', 'Accents and states', 'Shade, tint and scheme', 'Game screen (HUD)', 'Terminal']);
    expect(document.querySelectorAll('[data-token]')).toHaveLength(20 + 7 + 2);
    expect(hexField('Page').value).toBe(getPalette('level-9').ui.bg);
  });

  it('a valid #rrggbb typed in the text field changes that one token and nothing else', () => {
    const { onChange, props } = setup();
    fireEvent.change(hexField('Accent'), { target: { value: '#12ab34' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0] as ThemePalette;
    expect(next.ui.accent).toBe('#12ab34');
    expect(setTokenValue(next, 'ui.accent', props.palette.ui.accent)).toEqual(props.palette);
  });

  it('keeps an invalid entry in the field while it is typed, changes nothing, flags it, and shows the last valid value again on blur', () => {
    const { onChange } = setup();
    const field = hexField('Accent');
    fireEvent.change(field, { target: { value: '#12ab' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(field.value).toBe('#12ab');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    fireEvent.blur(field);
    expect(field.value).toBe(getPalette('level-9').ui.accent);
    expect(field).toHaveAttribute('aria-invalid', 'false');
  });

  it('refuses names, short hex and trailing text', () => {
    const { onChange } = setup();
    for (const bad of ['red', '#fff', '#12ab34;', 'abcdef']) fireEvent.change(hexField('Text'), { target: { value: bad } });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a colour chosen with the colour input is stored in the form the token uses: hex, "r g b" triplet or rgba keeping its opacity', () => {
    const { onChange } = setup();
    fireEvent.change(screen.getByLabelText('Page colour'), { target: { value: '#112233' } });
    expect((onChange.mock.calls[0][0] as ThemePalette).ui.bg).toBe('#112233');
    fireEvent.change(screen.getByLabelText('Shadow colour'), { target: { value: '#102030' } });
    expect((onChange.mock.calls[1][0] as ThemePalette).ui['shade-rgb']).toBe('16 32 48');
    fireEvent.change(screen.getByLabelText('HUD glow colour'), { target: { value: '#0a141e' } });
    const glow = (onChange.mock.calls[2][0] as ThemePalette).hud.accentGlow;
    expect(glow).toMatch(/^rgba\(10, 20, 30, /);
    expect(glow).toBe(`rgba(10, 20, 30, ${getPalette('level-9').hud.accentGlow.match(/([\d.]+)\)$/)![1]})`);
  });

  it('shows a triplet token as the colour it is, and the opacity field changes only the alpha', () => {
    const { onChange } = setup();
    expect(hexField('Shadow').value).toBe('#101018');
    fireEvent.change(screen.getByLabelText('HUD glow opacity'), { target: { value: '0.8' } });
    const next = onChange.mock.calls[0][0] as ThemePalette;
    expect(next.hud.accentGlow).toBe('rgba(26, 43, 184, 0.8)');
    fireEvent.change(screen.getByLabelText('HUD glow opacity'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('HUD glow opacity'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('the scheme is a light/dark toggle that marks the current one', () => {
    const { onChange } = setup();
    const group = screen.getByRole('radiogroup', { name: 'Light or dark' });
    expect(within(group).getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');
    expect(within(group).getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(within(group).getByRole('radio', { name: 'Dark' }));
    expect((onChange.mock.calls[0][0] as ThemePalette).ui.scheme).toBe('dark');
  });

  it('Reset on a token is off while it equals where editing began, and puts that value back when it differs', () => {
    const changed = setTokenValue(clone('level-9'), 'ui.accent', '#000001');
    const { onChange } = setup(changed);
    expect(screen.getByRole('button', { name: 'Reset Page' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Reset Accent' }));
    expect(getTokenValue(onChange.mock.calls[0][0] as ThemePalette, 'ui.accent')).toBe(getPalette('level-9').ui.accent);
  });

  it('Reset theme goes back to the starting copy and is off when nothing changed', () => {
    const first = setup();
    expect(screen.getByRole('button', { name: 'Reset theme' })).toBeDisabled();
    first.unmount();
    const { onChange } = setup(setTokenValue(clone('level-9'), 'ui.bg', '#000002'));
    fireEvent.click(screen.getByRole('button', { name: 'Reset theme' }));
    expect(onChange).toHaveBeenCalledWith(getPalette('level-9'));
  });

  it('Undo and Redo follow what the owner says can be undone, and call their handlers', () => {
    const none = setup();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled();
    none.unmount();
    const { props } = setup(clone('level-9'), { canUndo: true, canRedo: true });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(props.onUndo).toHaveBeenCalledTimes(1);
    expect(props.onRedo).toHaveBeenCalledTimes(1);
  });

  it('shows a contrast warning beside the colour it concerns and not beside the others, and never disables anything', () => {
    const bad = setTokenValue(clone('level-9'), 'ui.text', getPalette('level-9').ui.bg);
    setup(bad, { warnings: contrastWarnings(bad) });
    const textRow = document.querySelector('[data-token="ui.text"]') as HTMLElement;
    expect(within(textRow).getByRole('list', { name: 'Contrast warnings' })).toHaveTextContent('text on bg: 1.00 (needs 4.5)');
    const dangerRow = document.querySelector('[data-token="ui.danger"]') as HTMLElement;
    expect(within(dangerRow).queryByRole('list')).not.toBeInTheDocument();
    expect(hexField('Text')).toBeEnabled();
  });

  it('shows black in the swatch for a value it cannot read, and an opacity change still writes a whole rgba value', () => {
    const odd = clone('level-9');
    odd.ui.bg = 'garbage';
    odd.hud.accentGlow = 'garbage';
    const { onChange } = setup(odd);
    expect((screen.getByLabelText('Page colour') as HTMLInputElement).value).toBe('#000000');
    expect(hexField('Page').value).toBe('');
    fireEvent.change(screen.getByLabelText('HUD glow opacity'), { target: { value: '0.5' } });
    expect((onChange.mock.calls[0][0] as ThemePalette).hud.accentGlow).toBe('rgba(0, 0, 0, 0.5)');
  });

  it('keeps every row where it is while a value is typed (SETTINGS-08)', () => {
    const order = () => Array.from(document.querySelectorAll('[data-token]')).map((el) => el.getAttribute('data-token'));
    const { rerender, props } = setup();
    const before = order();
    fireEvent.change(hexField('Page'), { target: { value: '#1' } });
    fireEvent.change(hexField('Page'), { target: { value: '#112233' } });
    rerender(<TokenEditor {...props} palette={setTokenValue(props.palette, 'ui.bg', '#112233')} />);
    expect(order()).toEqual(before);
    expect(hexField('Page').value).toBe('#112233');
  });
});
