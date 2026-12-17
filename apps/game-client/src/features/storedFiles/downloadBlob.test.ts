import { downloadBlob } from './downloadBlob';

describe('downloadBlob', () => {
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  let clicked: Array<{ href: string; download: string }>;
  let clickSpy: jest.SpyInstance;

  beforeEach(() => {
    clicked = [];
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => 'blob:placeholder-1') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download });
    });
  });

  afterEach(() => {
    clickSpy.mockRestore();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: original.create });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: original.revoke });
  });

  it('clicks one link for the blob under the given file name, then releases the URL', () => {
    const blob = new Blob(['placeholder'], { type: 'text/plain' });
    downloadBlob(blob, 'placeholder.txt');

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual([{ href: 'blob:placeholder-1', download: 'placeholder.txt' }]);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:placeholder-1');
  });
});
