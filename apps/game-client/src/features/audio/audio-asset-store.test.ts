import { installFakeIndexedDb, type FakeIndexedDbController } from '../../testing/fakeIndexedDb';
import { deleteAudioAsset, getAudioAssetBlob, listAudioAssets, saveAudioAsset } from './audio-asset-store';

// The fake database copies stored values through JSON, so it cannot hold a real Blob: a plain object with the same fields
// the store reads (name, type, size) stands in for the file.
const file = (name: string, size: number, type = 'audio/wav') => ({ name, size, type }) as unknown as File;

let fake: FakeIndexedDbController;

beforeEach(() => {
  fake = installFakeIndexedDb();
});

afterEach(() => {
  jest.restoreAllMocks();
  fake.uninstall();
});

/** Writes a record straight into the database, as an older version of the app would have. */
function putRaw(record: Record<string, unknown>): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('sa_audio_assets_v1', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('assets', { keyPath: 'id' });
    open.onsuccess = () => {
      const db = open.result;
      const t = db.transaction('assets', 'readwrite');
      t.objectStore('assets').put(record);
      t.oncomplete = () => {
        db.close();
        resolve();
      };
      t.onerror = () => reject(t.error);
    };
    open.onerror = () => reject(open.error);
  });
}

describe('listAudioAssets', () => {
  it('lists nothing for an empty store', async () => {
    await expect(listAudioAssets()).resolves.toEqual([]);
  });

  it('lists each stored file with its name, type, size and date, newest first', async () => {
    jest.spyOn(Date, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(1000);
    const a = await saveAudioAsset(file('boop.wav', 12));
    jest.spyOn(Date, 'now').mockReturnValue(5000);
    const b = await saveAudioAsset(file('ding.mp3', 3000, 'audio/mpeg'));

    const list = await listAudioAssets();

    expect(list).toEqual([
      { id: b.assetId, name: 'ding.mp3', mime: 'audio/mpeg', size: 3000, createdAt: 5000 },
      { id: a.assetId, name: 'boop.wav', mime: 'audio/wav', size: 12, createdAt: 1000 },
    ]);
  });

  it('keeps two files with the same name as two entries with different ids (E14)', async () => {
    const a = await saveAudioAsset(file('same.wav', 1));
    const b = await saveAudioAsset(file('same.wav', 2));
    const list = await listAudioAssets();
    expect(list.map((x) => x.id).sort()).toEqual([a.assetId, b.assetId].sort());
  });

  it('takes the size of a record saved before sizes were stored from its blob (E10)', async () => {
    await putRaw({ id: 'legacy', name: 'old.wav', mime: 'audio/wav', blob: { size: 777 }, createdAt: 10 });
    const [row] = await listAudioAssets();
    expect(row).toEqual({ id: 'legacy', name: 'old.wav', mime: 'audio/wav', size: 777, createdAt: 10 });
  });

  it('shows a size of 0 for a record with neither a size nor a blob, never NaN (E10)', async () => {
    await putRaw({ id: 'odd', name: 'odd.wav', mime: 'audio/wav', createdAt: 10 });
    const [row] = await listAudioAssets();
    expect(row.size).toBe(0);
  });

  it('rejects when the database cannot be opened, so the tab can say so (E8)', async () => {
    fake.failNextOpen({ name: 'SecurityError', message: 'blocked' });
    await expect(listAudioAssets()).rejects.toBeDefined();
  });

  it('rejects when the read fails (E18)', async () => {
    await saveAudioAsset(file('boop.wav', 1));
    fake.failNextRequest({ op: 'getAll', store: 'assets' }, { name: 'UnknownError' });
    await expect(listAudioAssets()).rejects.toBeDefined();
  });
});

describe('saving and deleting', () => {
  it('stores the size of the chosen file', async () => {
    const { assetId } = await saveAudioAsset(file('boop.wav', 4321));
    const [row] = await listAudioAssets();
    expect(row).toMatchObject({ id: assetId, size: 4321 });
  });

  it('a deleted file leaves the list and its bytes can no longer be read', async () => {
    const { assetId } = await saveAudioAsset(file('boop.wav', 5));
    await expect(getAudioAssetBlob(assetId)).resolves.not.toBeNull();

    await deleteAudioAsset(assetId);

    await expect(listAudioAssets()).resolves.toEqual([]);
    await expect(getAudioAssetBlob(assetId)).resolves.toBeNull();
  });

  it('deleting with no id does nothing and does not open the database', async () => {
    await deleteAudioAsset('');
    expect(fake.opens).toBe(0);
  });

  it('a delete that storage refuses rejects and leaves the file listed (E18)', async () => {
    const { assetId } = await saveAudioAsset(file('boop.wav', 5));
    fake.failNextRequest({ op: 'delete', store: 'assets' }, { name: 'QuotaExceededError' });

    await expect(deleteAudioAsset(assetId)).rejects.toBeDefined();

    expect((await listAudioAssets()).map((x) => x.id)).toEqual([assetId]);
  });
});
