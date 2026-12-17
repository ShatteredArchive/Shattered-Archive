import { limitToField } from './sessionLogFormat';

describe('limitToField', () => {
  it.each([
    [undefined, { text: '', unit: 'MB' }],
    [500, { text: '0.49', unit: 'KB' }],
    [2048, { text: '2', unit: 'KB' }],
    [5 * 1024 ** 2, { text: '5', unit: 'MB' }],
    [1.5 * 1024 ** 3, { text: '1.5', unit: 'GB' }],
  ])('shows a limit of %p as %p', (bytes, expected) => {
    expect(limitToField(bytes)).toEqual(expected);
  });
});
