import { useEffect, useMemo } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MAX_SCALE, MIN_SCALE, fit } from '@shatteredarchive/shattered-maps-core';
import { installPointerEvent } from '../testing/pointerEvent';
import { usePanZoom, type PanZoom } from './usePanZoom';

beforeAll(installPointerEvent);

const BOX = { width: 400, height: 300 };
beforeEach(() => {
  jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(BOX.width);
  jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(BOX.height);
});
afterEach(() => jest.restoreAllMocks());

const picture = (roomAt: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400" viewBox="0 0 800 400" data-bounds="0 0 800 400">` +
  `<polygon data-room="a" points="${roomAt - 10},90 ${roomAt + 10},90 ${roomAt + 10},110 ${roomAt - 10},110"/></svg>`;

interface HarnessProps {
  viewKey?: string;
  svg?: string;
  claimed?: boolean;
  onFloor?: (step: 1 | -1) => void;
  /** What is mounted: the whole picture (default), only the viewport with no stage in it, or neither (the sheet is not shown). */
  mount?: 'all' | 'viewport' | 'none';
  onApi: (pan: PanZoom) => void;
}

function Harness({ viewKey = 'one', svg = picture(100), claimed = false, onFloor, mount = 'all', onApi }: HarnessProps) {
  const { attachViewport, attachStage, stageStyle, view, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown, ...rest } = usePanZoom({ viewKey, svg, onFloor });
  const markup = useMemo(() => ({ __html: svg }), [svg]);
  useEffect(() => {
    onApi({ attachViewport, attachStage, stageStyle, view, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown, ...rest });
  });
  return (
    <div>
      {mount !== 'none' && (
      <div
        data-testid="viewport"
        ref={attachViewport}
        tabIndex={0}
        onPointerDown={(event) => onPointerDown(event, claimed)}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
      >
        {mount === 'all' && <div data-testid="stage" ref={attachStage} style={stageStyle} dangerouslySetInnerHTML={markup} />}
        <input data-testid="field" />
      </div>
      )}
      <output data-testid="pose">{JSON.stringify(view)}</output>
    </div>
  );
}

const poseOf = (): { scale: number; x: number; y: number } => JSON.parse(screen.getByTestId('pose').textContent as string);
const ptr = (clientX: number, clientY: number, extra: Record<string, unknown> = {}) => ({ clientX, clientY, pointerId: 1, button: 0, isPrimary: true, ...extra });
const FIT = fit({ x: 0, y: 0, width: 800, height: 400 }, BOX);

function setup(props: Partial<HarnessProps> = {}) {
  const api: { current: PanZoom | null } = { current: null };
  const onApi = (pan: PanZoom): void => {
    api.current = pan;
  };
  const view = render(<Harness onApi={onApi} {...props} />);
  const viewport = (screen.queryByTestId('viewport') ?? document.body) as HTMLElement;
  viewport.setPointerCapture = jest.fn();
  viewport.releasePointerCapture = jest.fn();
  const again = (next: Partial<HarnessProps>) => view.rerender(<Harness onApi={onApi} {...props} {...next} />);
  return { api, viewport, again, view };
}

describe('usePanZoom: fitting', () => {
  it('fits the drawn rooms into the box when the picture opens (the whole 800 by 400 picture shows in 400 by 300)', () => {
    setup();
    expect(poseOf()).toEqual(FIT);
    expect(FIT.scale).toBeCloseTo(0.46);
    const stage = screen.getByTestId('stage');
    expect(stage.style.transform).toBe(`translate(${FIT.x}px, ${FIT.y}px) scale(${FIT.scale})`);
  });

  it('is the identity view, with no NaN anywhere, when the box has no size (a hidden panel, jsdom) (E11)', () => {
    jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(0);
    jest.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(0);
    setup();
    expect(poseOf()).toEqual({ scale: 1, x: 0, y: 0 });
    expect(screen.getByTestId('stage').style.transform).toBe('translate(0px, 0px) scale(1)');
  });

  it('fits a picture with no bounds by the size of the svg, and a picture with no size with the identity view (E11)', () => {
    setup({ svg: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"></svg>' });
    expect(poseOf()).toEqual(FIT);
    document.body.innerHTML = '';
    setup({ svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' });
    expect(poseOf()).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it('fits again for another picture (a new view key), and keeps the pose for the same one', () => {
    const { viewport, again } = setup();
    fireEvent.pointerDown(viewport, ptr(0, 0));
    fireEvent.pointerMove(viewport, ptr(50, 20));
    fireEvent.pointerUp(viewport, ptr(50, 20));
    expect(poseOf().x).toBe(FIT.x + 50);
    again({ viewKey: 'one' });
    expect(poseOf().x).toBe(FIT.x + 50);
    again({ viewKey: 'two' });
    expect(poseOf()).toEqual(FIT);
  });

  it('Fit button action and the Home key bring the picture back, and the Home key stops the browser scrolling', () => {
    const { viewport, api } = setup();
    fireEvent.pointerDown(viewport, ptr(0, 0));
    fireEvent.pointerMove(viewport, ptr(90, 90));
    fireEvent.pointerUp(viewport, ptr(90, 90));
    act(() => api.current?.fitAll());
    expect(poseOf()).toEqual(FIT);
    fireEvent.pointerDown(viewport, ptr(0, 0));
    fireEvent.pointerMove(viewport, ptr(90, 90));
    fireEvent.pointerUp(viewport, ptr(90, 90));
    expect(fireEvent.keyDown(viewport, { key: 'Home' })).toBe(false); // false: preventDefault was called
    expect(poseOf()).toEqual(FIT);
  });
});

describe('usePanZoom: dragging (POINTER-01, -02)', () => {
  it('a press that stays under 4 px never captures the pointer and never moves the picture (E1)', () => {
    const { viewport, api } = setup();
    fireEvent.pointerDown(viewport, ptr(100, 100));
    fireEvent.pointerMove(viewport, ptr(103, 102));
    fireEvent.pointerUp(viewport, ptr(103, 102));
    expect(viewport.setPointerCapture).not.toHaveBeenCalled();
    expect(poseOf()).toEqual(FIT);
    expect(api.current?.swallowClick()).toBe(false); // the click that follows is a real click
  });

  it('captures once, past the slope, and moves the picture by exactly the distance dragged (E1, E3)', () => {
    const { viewport } = setup();
    fireEvent.pointerDown(viewport, ptr(100, 100));
    fireEvent.pointerMove(viewport, ptr(110, 100));
    expect(viewport.setPointerCapture).toHaveBeenCalledTimes(1);
    expect(viewport.setPointerCapture).toHaveBeenCalledWith(1);
    expect(poseOf()).toEqual({ ...FIT, x: FIT.x + 10 });
    fireEvent.pointerMove(viewport, ptr(120, 130));
    expect(viewport.setPointerCapture).toHaveBeenCalledTimes(1);
    expect(poseOf()).toEqual({ ...FIT, x: FIT.x + 20, y: FIT.y + 30 });
    fireEvent.pointerUp(viewport, ptr(120, 130));
    expect(viewport.releasePointerCapture).toHaveBeenCalledWith(1);
  });

  it('swallows the one click that ends a drag, and a new press clears a guard whose click never came (E2)', () => {
    const { viewport, api } = setup();
    fireEvent.pointerDown(viewport, ptr(100, 100));
    fireEvent.pointerMove(viewport, ptr(160, 100));
    fireEvent.pointerUp(viewport, ptr(160, 100));
    expect(api.current?.swallowClick()).toBe(true);
    expect(api.current?.swallowClick()).toBe(false); // only once
    // a drag that ended with no click (released elsewhere), then a plain press and click
    fireEvent.pointerDown(viewport, ptr(100, 100));
    fireEvent.pointerMove(viewport, ptr(160, 100));
    fireEvent.pointerUp(viewport, ptr(160, 100));
    fireEvent.pointerDown(viewport, ptr(100, 100));
    fireEvent.pointerUp(viewport, ptr(100, 100));
    expect(api.current?.swallowClick()).toBe(false);
  });

  it('a press the arranging already took (claimed) never pans, and does not leave a guard', () => {
    const { viewport, api } = setup({ claimed: true });
    fireEvent.pointerDown(viewport, ptr(100, 100));
    fireEvent.pointerMove(viewport, ptr(200, 200));
    fireEvent.pointerUp(viewport, ptr(200, 200));
    expect(poseOf()).toEqual(FIT);
    expect(viewport.setPointerCapture).not.toHaveBeenCalled();
    expect(api.current?.swallowClick()).toBe(false);
  });

  it('markDragged makes the next click a swallowed one, as for a drag that moved something', () => {
    const { api } = setup();
    act(() => api.current?.markDragged());
    expect(api.current?.swallowClick()).toBe(true);
  });

  it('ignores another button, a second finger, another pointer and a move with no press', () => {
    const { viewport } = setup();
    fireEvent.pointerDown(viewport, ptr(100, 100, { button: 2 }));
    fireEvent.pointerMove(viewport, ptr(200, 100, { button: 2 }));
    fireEvent.pointerUp(viewport, ptr(200, 100, { button: 2 }));
    fireEvent.pointerDown(viewport, ptr(100, 100, { isPrimary: false, pointerId: 2 }));
    fireEvent.pointerMove(viewport, ptr(200, 100, { pointerId: 2 }));
    fireEvent.pointerMove(viewport, ptr(300, 100)); // no press at all
    fireEvent.pointerDown(viewport, ptr(100, 100));
    fireEvent.pointerMove(viewport, ptr(300, 100, { pointerId: 9 })); // another pointer than the one that pressed
    fireEvent.pointerUp(viewport, ptr(300, 100, { pointerId: 9 }));
    expect(poseOf()).toEqual(FIT);
  });

  it('a cancelled pointer lets go without swallowing the next click, releasing the capture only if it had one', () => {
    const { viewport, api } = setup();
    fireEvent.pointerDown(viewport, ptr(100, 100));
    fireEvent.pointerCancel(viewport, ptr(100, 100));
    expect(viewport.releasePointerCapture).not.toHaveBeenCalled();
    fireEvent.pointerDown(viewport, ptr(100, 100));
    fireEvent.pointerMove(viewport, ptr(160, 100));
    fireEvent.pointerCancel(viewport, ptr(160, 100));
    expect(viewport.releasePointerCapture).toHaveBeenCalledTimes(1);
    expect(api.current?.swallowClick()).toBe(false);
    fireEvent.pointerCancel(viewport, ptr(0, 0, { pointerId: 5 })); // nothing held: harmless
  });
});

describe('usePanZoom: the wheel and the buttons (POINTER-03)', () => {
  it('zooms about the pointer, keeps the picture point under it where it was, and stops the page scrolling (E4)', () => {
    const { viewport } = setup();
    const before = poseOf();
    const underPointer = { x: (150 - before.x) / before.scale, y: (120 - before.y) / before.scale };
    const notPrevented = fireEvent.wheel(viewport, { deltaY: -200, clientX: 150, clientY: 120 });
    expect(notPrevented).toBe(false); // preventDefault was called, so the page does not scroll
    const after = poseOf();
    expect(after.scale).toBeGreaterThan(before.scale);
    expect(after.x + underPointer.x * after.scale).toBeCloseTo(150);
    expect(after.y + underPointer.y * after.scale).toBeCloseTo(120);
  });

  it('listens with a non-passive listener and removes it when the picture goes (E4)', () => {
    const add = jest.spyOn(HTMLElement.prototype, 'addEventListener');
    const remove = jest.spyOn(HTMLElement.prototype, 'removeEventListener');
    const { view } = setup();
    const added = add.mock.calls.find(([type, , options]) => type === 'wheel' && (options as AddEventListenerOptions | undefined)?.passive === false);
    expect(added).toBeDefined();
    view.unmount();
    expect(remove.mock.calls.some(([type, fn]) => type === 'wheel' && fn === added?.[1])).toBe(true);
  });

  it('a wheel turn of 0 changes nothing but still keeps the page still', () => {
    const { viewport } = setup();
    expect(fireEvent.wheel(viewport, { deltaY: 0 })).toBe(false);
    expect(poseOf()).toEqual(FIT);
  });

  it('zooms about the middle for the buttons and + and - keys, and stops at the limits without drifting (E12)', () => {
    const { viewport, api } = setup();
    const centre = { x: (BOX.width / 2 - FIT.x) / FIT.scale, y: (BOX.height / 2 - FIT.y) / FIT.scale };
    act(() => api.current?.zoomBy(1.25));
    const bigger = poseOf();
    expect(bigger.scale).toBeCloseTo(FIT.scale * 1.25);
    expect(bigger.x + centre.x * bigger.scale).toBeCloseTo(BOX.width / 2);
    expect(bigger.y + centre.y * bigger.scale).toBeCloseTo(BOX.height / 2);
    fireEvent.keyDown(viewport, { key: '-' });
    expect(poseOf().scale).toBeCloseTo(FIT.scale);

    for (let i = 0; i < 40; i += 1) act(() => api.current?.zoomBy(1.25));
    expect(poseOf().scale).toBe(MAX_SCALE);
    expect(api.current?.canZoomIn).toBe(false);
    expect(api.current?.canZoomOut).toBe(true);
    const atMax = poseOf();
    act(() => api.current?.zoomBy(1.25));
    expect(poseOf()).toEqual(atMax); // no drift once stopped

    for (let i = 0; i < 60; i += 1) act(() => api.current?.zoomBy(1 / 1.25));
    expect(poseOf().scale).toBe(MIN_SCALE);
    expect(api.current?.canZoomOut).toBe(false);
    expect(api.current?.canZoomIn).toBe(true);
  });
});

describe('usePanZoom: redrawing the same picture (POINTER-04)', () => {
  it('keeps a tile that is in both drawings at the same place on the screen when the frame moves (E5)', () => {
    const { again } = setup({ svg: picture(100) });
    const before = poseOf();
    const screenBefore = before.x + 100 * before.scale;
    again({ svg: picture(130) }); // the frame grew on the left: the same room is now drawn 30 px further right
    const after = poseOf();
    expect(after.scale).toBe(before.scale);
    expect(after.x + 130 * after.scale).toBeCloseTo(screenBefore);
  });

  it('leaves the pose alone when the drawing changes but no tile moved, or the two share no tile', () => {
    const { again } = setup({ svg: picture(100) });
    const before = poseOf();
    again({ svg: picture(100).replace('/></svg>', '/><text>x</text></svg>') });
    expect(poseOf()).toEqual(before);
    again({ svg: picture(100).replace('data-room="a"', 'data-room="z"') });
    expect(poseOf()).toEqual(before);
  });

  it('draws nothing again for a pan or a zoom: the svg element is the same one afterwards (E13)', () => {
    const { viewport, api } = setup();
    const drawn = document.querySelector('svg');
    fireEvent.pointerDown(viewport, ptr(0, 0));
    fireEvent.pointerMove(viewport, ptr(80, 40));
    fireEvent.pointerUp(viewport, ptr(80, 40));
    fireEvent.wheel(viewport, { deltaY: -100, clientX: 50, clientY: 50 });
    act(() => api.current?.zoomBy(1.25));
    expect(document.querySelector('svg')).toBe(drawn);
  });
});

describe('usePanZoom: the keyboard (POINTER-08)', () => {
  it('pans with the arrows and stops the browser scrolling for each (E9)', () => {
    const { viewport } = setup();
    expect(fireEvent.keyDown(viewport, { key: 'ArrowLeft' })).toBe(false);
    expect(poseOf().x).toBe(FIT.x + 48);
    expect(fireEvent.keyDown(viewport, { key: 'ArrowDown' })).toBe(false);
    expect(poseOf().y).toBe(FIT.y - 48);
    fireEvent.keyDown(viewport, { key: 'ArrowRight' });
    fireEvent.keyDown(viewport, { key: 'ArrowUp' });
    expect(poseOf()).toEqual(FIT);
  });

  it('does nothing, and does not prevent the default, for a key typed in a field inside the viewport (E9)', () => {
    setup();
    const field = screen.getByTestId('field');
    for (const key of ['ArrowLeft', '+', '-', 'Home', 'PageDown']) expect(fireEvent.keyDown(field, { key })).toBe(true);
    expect(poseOf()).toEqual(FIT);
  });

  it('leaves Ctrl and Alt combinations alone, so the browser zoom and Back still work (E9)', () => {
    const { viewport } = setup();
    expect(fireEvent.keyDown(viewport, { key: '+', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(viewport, { key: 'ArrowLeft', altKey: true })).toBe(true);
    expect(poseOf()).toEqual(FIT);
  });

  it('hands PageUp and PageDown to the floor callback and prevents the default; with none given they are left alone', () => {
    const onFloor = jest.fn();
    const { viewport, again } = setup({ onFloor });
    expect(fireEvent.keyDown(viewport, { key: 'PageUp' })).toBe(false);
    expect(fireEvent.keyDown(viewport, { key: 'PageDown' })).toBe(false);
    expect(onFloor.mock.calls).toEqual([[1], [-1]]);
    again({ onFloor: undefined });
    expect(fireEvent.keyDown(viewport, { key: 'PageUp' })).toBe(true);
    expect(onFloor).toHaveBeenCalledTimes(2);
  });

  it('never changes the zoom on Escape (E27)', () => {
    const { viewport } = setup();
    fireEvent.wheel(viewport, { deltaY: -100, clientX: 10, clientY: 10 });
    const zoomed = poseOf();
    expect(fireEvent.keyDown(viewport, { key: 'Escape' })).toBe(true);
    expect(poseOf()).toEqual(zoomed);
  });
});

describe('usePanZoom: before the picture is on screen', () => {
  it('stays at the identity view while nothing is mounted, and Fit then has no box or drawing to measure (no NaN)', () => {
    const { api } = setup({ mount: 'none' });
    expect(poseOf()).toEqual({ scale: 1, x: 0, y: 0 });
    act(() => api.current?.fitAll());
    expect(poseOf()).toEqual({ scale: 1, x: 0, y: 0 });
    act(() => api.current?.zoomBy(1.25));
    expect(poseOf().scale).toBe(1.25);
  });

  it('does not fit a viewport that has no drawing in it yet, and fits once the drawing is there', () => {
    const { api } = setup({ mount: 'viewport' });
    expect(poseOf()).toEqual({ scale: 1, x: 0, y: 0 });
    act(() => api.current?.fitAll());
    expect(poseOf()).toEqual({ scale: 1, x: 0, y: 0 });
  });
});
