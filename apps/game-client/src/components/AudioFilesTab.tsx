// apps/game-client/src/components/AudioFilesTab.tsx
// Audio settings > Files: the sound files the player chose, where each is used, and Play / Download / Delete. Files are chosen
// on the Sounds tab; this tab only manages what is already stored. A file the default beep or a rule uses (in the saved
// settings or in this window's unsaved draft) cannot be deleted until that sound is changed. A delete here is immediate and is
// not part of Save or Cancel.
import React, { useState } from 'react';
import styles from '../styles/AudioSettingsModal.module.scss';
import { useAudioFiles, type AudioFileRow } from '../hooks/useAudioFiles';
import { describeUse, type AudioAssetUse } from '../features/audio/audio-asset-usage';
import type { AudioSettings } from '../features/audio/audio-settings-store';
import { formatBytes, formatWhen } from '../features/storedFiles/storedFilesFormat';
import { StorageUsage } from './StorageUsage';
import { StoredItemList, StoredNotice, type StoredItem } from './StoredItemList';

const sentenceOf = (uses: AudioAssetUse[]) => uses.map(describeUse).join(' and ');

function toItem(file: AudioFileRow): StoredItem {
  return {
    id: file.id,
    title: file.name,
    meta: `${formatBytes(file.size)} · ${formatWhen(file.createdAt)} · ${
      file.uses.length > 0 ? `Used by ${sentenceOf(file.uses)}` : 'Not used'
    }`,
    badge: file.uses.length > 0 ? { text: 'In use', tone: 'ok' } : undefined,
  };
}

export const AudioFilesTab: React.FC<{ draft: AudioSettings }> = ({ draft }) => {
  const files = useAudioFiles(draft);
  const [notice, setNotice] = useState<string | null>(null);
  const ready = files.state.kind === 'ready' ? files.state : null;
  const inUse = new Set(ready?.files.filter((f) => f.uses.length > 0).map((f) => f.id));

  const onDelete = async (id: string) => {
    const result = await files.remove(id);
    if (result.ok) return;
    setNotice(
      result.reason === 'in-use'
        ? `This file is used by ${sentenceOf(result.uses)}. Change that sound first, then delete it.`
        : 'The file could not be deleted.',
    );
  };

  const onDownload = async (item: StoredItem) => {
    const result = await files.download(item.id, item.title);
    if (!result.ok) setNotice(result.reason === 'missing' ? 'That file is no longer stored.' : 'The file could not be downloaded.');
  };

  return (
    <div className={styles.section}>
      <div className={styles.hint}>
        The sound files you chose on the Sounds tab. They stay in this browser on this device and are never uploaded.
      </div>

      {files.state.kind === 'unavailable' && (
        <StoredNotice>
          Stored sound files could not be read from browser storage (private browsing can block it).
        </StoredNotice>
      )}
      {files.state.kind === 'loading' && <div className={styles.hint}>Loading…</div>}

      {ready && (
        <StorageUsage
          totalBytes={ready.totalBytes}
          count={ready.files.length}
          noun={['file', 'files']}
          estimate={files.estimate}
        />
      )}

      {notice && <StoredNotice>{notice}</StoredNotice>}

      {ready && ready.files.length === 0 && (
        <div className={styles.hint}>No sound files are stored. Choose one on the Sounds tab.</div>
      )}
      {ready && ready.files.length > 0 && (
        <StoredItemList
          listLabel="Stored sound files"
          items={ready.files.map(toItem)}
          labels={{
            play: (item) => `Play ${item.title}`,
            download: (item) => `Download ${item.title}`,
            delete: (item) => `Delete ${item.title}`,
            confirmDelete: (item) => `Confirm delete of ${item.title}`,
          }}
          onActivity={() => setNotice(null)}
          // A file in use is refused straight away with the reason; any other file asks first.
          needsConfirm={(item) => !inUse.has(item.id)}
          onPlay={(item) => void files.play(item.id)}
          onDownload={(item) => void onDownload(item)}
          onDelete={(item) => void onDelete(item.id)}
        />
      )}
    </div>
  );
};

export default AudioFilesTab;
