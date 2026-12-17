import { removeAudioFile } from './audio-asset-files';
import { deleteAudioAsset } from './audio-asset-store';
import { forgetDecodedAudio } from './audio-beep';

jest.mock('./audio-asset-store', () => ({ deleteAudioAsset: jest.fn() }));
jest.mock('./audio-beep', () => ({ forgetDecodedAudio: jest.fn() }));

const del = deleteAudioAsset as jest.Mock;
const forget = forgetDecodedAudio as jest.Mock;

beforeEach(() => {
  del.mockReset();
  forget.mockReset();
});

describe('removeAudioFile', () => {
  it('deletes the record, then forgets the decoded copy (E5)', async () => {
    const order: string[] = [];
    del.mockImplementation(async () => void order.push('delete'));
    forget.mockImplementation(() => void order.push('forget'));

    await removeAudioFile('aud_1');

    expect(del).toHaveBeenCalledWith('aud_1');
    expect(forget).toHaveBeenCalledWith('aud_1');
    expect(order).toEqual(['delete', 'forget']);
  });

  it('still forgets the decoded copy when storage refuses the delete, and passes the failure on (E6)', async () => {
    del.mockRejectedValue(new Error('quota'));

    await expect(removeAudioFile('aud_2')).rejects.toThrow('quota');

    expect(forget).toHaveBeenCalledWith('aud_2');
  });
});
