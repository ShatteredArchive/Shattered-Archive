// apps/game-client/src/features/worldmap/route/mappedTales.test.ts
// The shipped list of tales is well formed, and the shape check says what is wrong with one that is not.
import { MAPPED_TALES, type Tale } from './mappedTales';
import { taleProblems } from './taleGuide';

const tale = (patch: Partial<Tale>): Tale => ({
  id: 't',
  title: 'T',
  status: 'mapped',
  steps: [{ label: 'Go', areaName: 'Algoron' }],
  ...patch,
});

describe('the shipped tales', () => {
  it('has one well formed entry per page of the guide', () => {
    expect(taleProblems(MAPPED_TALES)).toEqual([]);
    expect(MAPPED_TALES).toHaveLength(14);
    expect(MAPPED_TALES.filter((t) => t.place !== undefined)).toHaveLength(12);
  });

  it('claims no tale is mapped until its steps are written down', () => {
    expect(MAPPED_TALES.filter((t) => t.status !== 'not-mapped')).toEqual([]);
  });
});

describe('the shape check', () => {
  it.each<[string, Tale[], RegExp]>([
    ['an id used twice', [tale({}), tale({})], /missing or used twice/],
    ['no id', [tale({ id: ' ' })], /\(no id\): the id is missing/],
    ['no title', [tale({ title: '' })], /no title/],
    ['an unknown status', [tale({ status: 'done' as Tale['status'] })], /unknown status/],
    ['a mapped tale with no steps', [tale({ steps: [] })], /a mapped or partly mapped tale has steps/],
    ['an unmapped tale with steps', [tale({ status: 'not-mapped' })], /one not mapped has none/],
    ['a step with no label', [tale({ steps: [{ label: '', areaName: 'A' }] })], /step 1 needs a label and an area/],
    ['a step with no area', [tale({ steps: [{ label: 'Go', areaName: '' }] })], /step 1 needs a label and an area/],
    [
      'an empty room title',
      [tale({ steps: [{ label: 'Go', areaName: 'A', roomTitle: ' ' }] })],
      /step 1 has an empty room title/,
    ],
  ])('reports %s', (_name, tales, expected) => {
    expect(taleProblems(tales).join('\n')).toMatch(expected);
  });

  it('passes a partly mapped tale with a room title', () => {
    expect(
      taleProblems([tale({ status: 'partial', steps: [{ label: 'Go', areaName: 'A', roomTitle: 'R' }] })]),
    ).toEqual([]);
  });
});
