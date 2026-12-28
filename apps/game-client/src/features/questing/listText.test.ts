import { splitList } from './listText';

describe('splitList', () => {
  it('splits on commas, semicolons and lines, trims, and drops blanks', () => {
    expect(splitList('Ivory Waste,  Jovar ;\nPalm Beach, ,')).toEqual(['Ivory Waste', 'Jovar', 'Palm Beach']);
  });

  it('is empty for an empty or missing setting', () => {
    expect(splitList('')).toEqual([]);
    expect(splitList(undefined)).toEqual([]);
    expect(splitList(null)).toEqual([]);
  });

  it('reads a number as its text', () => {
    expect(splitList(5)).toEqual(['5']);
  });
});
