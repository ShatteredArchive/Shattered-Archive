import { formatMarks, MARK_IDS, marksOfSvg, parseMarks, sectorsOfSvg, type MarkId } from './marks.js';

describe('formatMarks', () => {
  it('writes the ids in the canonical order whatever order they were added in, and nothing for none', () => {
    expect(formatMarks(new Set<MarkId>(['maze', 'door', 'walked']))).toBe('walked,door,maze');
    expect(formatMarks(new Set<MarkId>())).toBe('');
    expect(formatMarks(new Set<MarkId>(MARK_IDS))).toBe(MARK_IDS.join(','));
  });
});

describe('parseMarks', () => {
  it('reads what formatMarks wrote', () => {
    const marks = new Set<MarkId>(['gap', 'stairs', 'arealink']);
    expect([...parseMarks(formatMarks(marks))].sort()).toEqual([...marks].sort());
  });

  it('gives nothing for an absent or empty value (a picture with no marks, a message, an older renderer)', () => {
    expect(parseMarks(null).size).toBe(0);
    expect(parseMarks(undefined).size).toBe(0);
    expect(parseMarks('').size).toBe(0);
  });

  it('drops an id this build does not know and keeps the others, trimming and counting each once', () => {
    expect([...parseMarks(' door , sparkle,door,,locked,__proto__,constructor ')].sort()).toEqual(['door', 'locked']);
  });
});

describe('marksOfSvg and sectorsOfSvg', () => {
  const svg = (attributes: string, inside = '') => `<svg xmlns="http://www.w3.org/2000/svg" aria-label="A &gt; B" ${attributes}><title>T</title>${inside}</svg>`;

  it('read the root element', () => {
    const picture = svg('data-sectors="inside,city" data-marks="walked,door"');
    expect([...marksOfSvg(picture)]).toEqual(['walked', 'door']);
    expect(sectorsOfSvg(picture)).toEqual(['inside', 'city']);
  });

  it('do not read an attribute that sits on a child or inside text, only the root tag', () => {
    const picture = svg('data-level="area"', '<g data-marks="stairs" data-sectors="city"></g><text>data-marks="door"</text>');
    expect(marksOfSvg(picture).size).toBe(0);
    expect(sectorsOfSvg(picture)).toEqual([]);
  });

  it('give nothing for a picture without the attributes and for text that is not an svg', () => {
    expect(marksOfSvg(svg('data-level="area"')).size).toBe(0);
    expect(marksOfSvg('').size).toBe(0);
    expect(marksOfSvg('<div data-marks="door"></div>').size).toBe(0);
    expect(sectorsOfSvg('<p data-sectors="city"></p>')).toEqual([]);
  });

  it('give an empty marks value as no marks, and an empty sectors value as none', () => {
    const picture = svg('data-sectors="" data-marks=""');
    expect(marksOfSvg(picture).size).toBe(0);
    expect(sectorsOfSvg(picture)).toEqual([]);
  });
});
