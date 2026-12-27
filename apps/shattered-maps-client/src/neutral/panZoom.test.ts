import { MAX_SCALE, MIN_SCALE, zoomAt, IDENTITY } from '@shatteredarchive/shattered-maps-core';
import { KEY_PAN, ZOOM_STEP, anchorOffset, anchorsOf, contentRect, keyAction, wheelFactor } from './panZoom';

const svgOf = (markup: string): Element => {
  const host = document.createElement('div');
  host.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`;
  return host.firstElementChild as Element;
};

describe('wheelFactor', () => {
  it('zooms in for a turn up and out for a turn down, by the same amount each way', () => {
    expect(wheelFactor(-100)).toBeGreaterThan(1);
    expect(wheelFactor(100)).toBeLessThan(1);
    expect(wheelFactor(-100) * wheelFactor(100)).toBeCloseTo(1);
  });

  it('changes nothing for a delta of 0 or one that is not a number', () => {
    expect(wheelFactor(0)).toBe(1);
    expect(wheelFactor(Number.NaN)).toBe(1);
    expect(wheelFactor(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it('turns lines and pages into pixels first (a mouse wheel in Firefox reports 3 lines a notch)', () => {
    expect(wheelFactor(-3, 1)).toBeCloseTo(wheelFactor(-48, 0));
    expect(wheelFactor(-1, 2)).toBeCloseTo(wheelFactor(-400, 0));
  });

  it('never lets one event throw the zoom across the range: a huge delta is worth the same as the cap', () => {
    expect(wheelFactor(-1_000_000)).toBe(wheelFactor(-400));
    expect(wheelFactor(1_000_000)).toBe(wheelFactor(400));
    // and the geometry still stops at its limits however many such events arrive
    let view = IDENTITY;
    for (let i = 0; i < 50; i += 1) view = zoomAt(view, wheelFactor(-1_000_000), 10, 10);
    expect(view.scale).toBe(MAX_SCALE);
    for (let i = 0; i < 100; i += 1) view = zoomAt(view, wheelFactor(1_000_000), 10, 10);
    expect(view.scale).toBe(MIN_SCALE);
  });
});

describe('keyAction', () => {
  it('maps the arrows to a pan of the picture (the picture goes the way the key points away from)', () => {
    expect(keyAction({ key: 'ArrowLeft' })).toEqual({ kind: 'pan', dx: KEY_PAN, dy: 0 });
    expect(keyAction({ key: 'ArrowRight' })).toEqual({ kind: 'pan', dx: -KEY_PAN, dy: 0 });
    expect(keyAction({ key: 'ArrowUp' })).toEqual({ kind: 'pan', dx: 0, dy: KEY_PAN });
    expect(keyAction({ key: 'ArrowDown' })).toEqual({ kind: 'pan', dx: 0, dy: -KEY_PAN });
  });

  it('maps + and = to zoom in, - to zoom out, Home to fit, PageUp and PageDown to a floor step', () => {
    expect(keyAction({ key: '+' })).toEqual({ kind: 'zoom', factor: ZOOM_STEP });
    expect(keyAction({ key: '=' })).toEqual({ kind: 'zoom', factor: ZOOM_STEP });
    expect(keyAction({ key: '-' })).toEqual({ kind: 'zoom', factor: 1 / ZOOM_STEP });
    expect(keyAction({ key: 'Home' })).toEqual({ kind: 'fit' });
    expect(keyAction({ key: 'PageUp' })).toEqual({ kind: 'floor', step: 1 });
    expect(keyAction({ key: 'PageDown' })).toEqual({ kind: 'floor', step: -1 });
  });

  it('leaves a key with Ctrl, Alt or Meta to the browser (its zoom, back and forward) and does not mind Shift', () => {
    expect(keyAction({ key: '+', ctrlKey: true })).toBeNull();
    expect(keyAction({ key: '-', ctrlKey: true })).toBeNull();
    expect(keyAction({ key: 'ArrowLeft', altKey: true })).toBeNull();
    expect(keyAction({ key: 'Home', metaKey: true })).toBeNull();
    expect(keyAction({ key: '+' })).not.toBeNull();
  });

  it('does nothing for a key typed in a field, a select or a text area, or into editable text', () => {
    for (const html of ['<input type="text">', '<textarea></textarea>', '<select><option>a</option></select>', '<div contenteditable="true"></div>', '<div contenteditable=""></div>']) {
      const host = document.createElement('div');
      host.innerHTML = html;
      const field = host.firstElementChild as Element;
      expect(keyAction({ key: 'ArrowLeft', target: field })).toBeNull();
      expect(keyAction({ key: '+', target: field })).toBeNull();
      expect(keyAction({ key: 'PageDown', target: field })).toBeNull();
    }
  });

  it('acts for a key on a button or on the viewport itself, and ignores a key it does not use', () => {
    const button = document.createElement('button');
    expect(keyAction({ key: 'ArrowLeft', target: button })).not.toBeNull();
    expect(keyAction({ key: 'ArrowLeft', target: null })).not.toBeNull();
    expect(keyAction({ key: 'a' })).toBeNull();
    expect(keyAction({ key: 'Escape' })).toBeNull();
    expect(keyAction({ key: 'Enter' })).toBeNull();
  });
});

describe('contentRect', () => {
  it('reads the rooms of the drawn floor from data-bounds', () => {
    const drawn = svgOf('');
    drawn.setAttribute('data-bounds', '10 20 300 150');
    expect(contentRect(drawn)).toEqual({ x: 10, y: 20, width: 300, height: 150 });
  });

  it('falls back to the size of the whole svg when there are no bounds or they are not four numbers', () => {
    const plain = svgOf('');
    plain.setAttribute('width', '420');
    plain.setAttribute('height', '120');
    expect(contentRect(plain)).toEqual({ x: 0, y: 0, width: 420, height: 120 });
    plain.setAttribute('data-bounds', '1 2 3');
    expect(contentRect(plain)).toEqual({ x: 0, y: 0, width: 420, height: 120 });
    plain.setAttribute('data-bounds', 'a b c d');
    expect(contentRect(plain)).toEqual({ x: 0, y: 0, width: 420, height: 120 });
  });

  it('is an empty rectangle for no picture or one with no size, never NaN', () => {
    expect(contentRect(null)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(contentRect(undefined)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(contentRect(svgOf(''))).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

describe('anchorsOf and anchorOffset', () => {
  it('finds the middle of a polygon tile, a rectangle box and a circle, keyed by what each is', () => {
    const svg = svgOf(
      '<polygon data-room="r1" points="0,0 10,0 10,10 0,10"/>' +
        '<rect data-area="a1" x="100" y="40" width="20" height="10"/>' +
        '<circle data-continent="c1" cx="7" cy="9" r="3"/>',
    );
    const anchors = anchorsOf(svg);
    expect(anchors.get('data-room:r1')).toEqual({ x: 5, y: 5 });
    expect(anchors.get('data-area:a1')).toEqual({ x: 110, y: 45 });
    expect(anchors.get('data-continent:c1')).toEqual({ x: 7, y: 9 });
  });

  it('skips an element with no usable position and keeps the first of two with the same key', () => {
    const svg = svgOf(
      '<polygon data-room="bad" points="a,b c,d"/><g data-room="none"/>' +
        '<polygon data-room="twice" points="0,0 2,0 2,2 0,2"/><polygon data-room="twice" points="50,50 52,50 52,52 50,52"/>' +
        '<rect data-area="nan" x="x" y="1" width="2" height="2"/><circle data-continent="nan" cx="q" cy="1"/>',
    );
    const anchors = anchorsOf(svg);
    expect([...anchors.keys()]).toEqual(['data-room:twice']);
    expect(anchors.get('data-room:twice')).toEqual({ x: 1, y: 1 });
    expect(anchorsOf(null).size).toBe(0);
  });

  it('measures how far the tiles in both drawings moved, on the first one they share', () => {
    const before = anchorsOf(svgOf('<polygon data-room="a" points="0,0 10,0 10,10 0,10"/><polygon data-room="b" points="20,0 30,0 30,10 20,10"/>'));
    const after = anchorsOf(svgOf('<polygon data-room="b" points="50,30 60,30 60,40 50,40"/><polygon data-room="a" points="30,30 40,30 40,40 30,40"/>'));
    expect(anchorOffset(before, after)).toEqual({ x: 30, y: 30 });
  });

  it('measures the shift most tiles share, so a tile that was itself dragged does not carry the view with it (the first tile is the dragged one)', () => {
    const tile = (id: string, x: number): string => `<polygon data-room="${id}" points="${x},0 ${x + 10},0 ${x + 10},10 ${x},10"/>`;
    const before = anchorsOf(svgOf(tile('dragged', 0) + tile('b', 20) + tile('c', 40) + tile('d', 60)));
    // "dragged" went 700 px right; the frame grew but did not shift, so the others did not move at all
    const after = anchorsOf(svgOf(tile('dragged', 700) + tile('b', 20) + tile('c', 40) + tile('d', 60)));
    expect(anchorOffset(before, after)).toEqual({ x: 0, y: 0 });
  });

  it('follows the frame when it shifted: every tile but the dragged one moved by the same amount', () => {
    const tile = (id: string, x: number): string => `<polygon data-room="${id}" points="${x},0 ${x + 10},0 ${x + 10},10 ${x},10"/>`;
    const before = anchorsOf(svgOf(tile('dragged', 0) + tile('b', 20) + tile('c', 40)));
    const after = anchorsOf(svgOf(tile('dragged', -300) + tile('b', 120) + tile('c', 140))); // the dragged tile went left past the old edge: the frame moved 100 right
    expect(anchorOffset(before, after)).toEqual({ x: 100, y: 0 });
  });

  it('breaks a tie by the first tile in both drawings', () => {
    const tile = (id: string, x: number): string => `<polygon data-room="${id}" points="${x},0 ${x + 10},0 ${x + 10},10 ${x},10"/>`;
    const before = anchorsOf(svgOf(tile('a', 0) + tile('b', 20)));
    const after = anchorsOf(svgOf(tile('a', 5) + tile('b', 90)));
    expect(anchorOffset(before, after)).toEqual({ x: 5, y: 0 });
  });

  it('is null when the two drawings share nothing (or one is empty)', () => {
    const one = anchorsOf(svgOf('<polygon data-room="a" points="0,0 2,0 2,2 0,2"/>'));
    const other = anchorsOf(svgOf('<polygon data-room="z" points="0,0 2,0 2,2 0,2"/>'));
    expect(anchorOffset(one, other)).toBeNull();
    expect(anchorOffset(new Map(), one)).toBeNull();
  });
});
