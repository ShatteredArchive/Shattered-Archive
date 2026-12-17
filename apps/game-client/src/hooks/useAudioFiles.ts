// apps/game-client/src/hooks/useAudioFiles.ts
// What the Audio settings Files tab needs: the stored sound files with where each is used, and the actions on them (play,
// download, delete). Storage is features/audio/audio-asset-store; this only reads and calls it. Mounted with the tab, so the
// list is read again every time the tab is shown (E9).
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  getAudioAssetBlob,
  listAudioAssets,
  type AudioAssetInfo,
} from '../features/audio/audio-asset-store';
import { removeAudioFile } from '../features/audio/audio-asset-files';
import { assetVolume, mergeUses, type AudioAssetUse } from '../features/audio/audio-asset-usage';
import { playBeepSound } from '../features/audio/audio-beep';
import { getAudioSettings, subscribeAudioSettings, type AudioSettings } from '../features/audio/audio-settings-store';
import { downloadBlob } from '../features/storedFiles/downloadBlob';
import { readStorageEstimate, type StorageEstimateInfo } from '../features/storedFiles/storageEstimate';

/** The volume a newly chosen file starts with in the Sounds tab; a file nothing uses is tried at that level. */
export const DEFAULT_FILE_VOLUME = 0.35;

export interface AudioFileRow extends AudioAssetInfo {
  uses: AudioAssetUse[];
}

export type AudioFilesState =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; files: AudioFileRow[]; totalBytes: number };

export type AudioFileActionResult =
  | { ok: true }
  | { ok: false; reason: 'in-use'; uses: AudioAssetUse[] }
  | { ok: false; reason: 'missing' | 'failed' };

type Loaded = { kind: 'loading' } | { kind: 'unavailable' } | { kind: 'ready'; files: AudioAssetInfo[] };

export function useAudioFiles(draft: AudioSettings) {
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' });
  const [estimate, setEstimate] = useState<StorageEstimateInfo | undefined>(undefined);
  const alive = useRef(false);
  // The saved settings, live: another tab that saves while the tab is open changes what counts as in use (E3).
  const saved = useSyncExternalStore(subscribeAudioSettings, getAudioSettings);

  const refresh = useCallback(async () => {
    try {
      const files = await listAudioAssets();
      if (alive.current) setLoaded({ kind: 'ready', files });
    } catch {
      if (alive.current) setLoaded({ kind: 'unavailable' });
    }
    const next = await readStorageEstimate();
    if (alive.current) setEstimate(next);
  }, []);

  useEffect(() => {
    alive.current = true;
    // The first read is a call-back of its own, not part of the effect body: it only ever sets state after storage answers.
    void Promise.resolve().then(refresh);
    return () => {
      alive.current = false;
    };
  }, [refresh]);

  const state = useMemo<AudioFilesState>(() => {
    if (loaded.kind !== 'ready') return loaded;
    const files = loaded.files.map((f) => ({ ...f, uses: mergeUses(draft, saved, f.id) }));
    return { kind: 'ready', files, totalBytes: files.reduce((sum, f) => sum + f.size, 0) };
  }, [loaded, draft, saved]);

  /** Deletes a file nothing uses. The saved settings are read now, not when the tab opened (E3). */
  const remove = useCallback(
    async (id: string): Promise<AudioFileActionResult> => {
      const uses = mergeUses(draft, getAudioSettings(), id);
      if (uses.length > 0) return { ok: false, reason: 'in-use', uses };
      try {
        await removeAudioFile(id);
      } catch {
        return { ok: false, reason: 'failed' };
      }
      await refresh();
      return { ok: true };
    },
    [draft, refresh],
  );

  const download = useCallback(
    async (id: string, fileName: string): Promise<AudioFileActionResult> => {
      try {
        const blob = await getAudioAssetBlob(id);
        if (!blob) return { ok: false, reason: 'missing' };
        downloadBlob(blob, fileName);
        return { ok: true };
      } catch {
        return { ok: false, reason: 'failed' };
      }
    },
    [],
  );

  /** Plays the file at the volume it is set to (the window's draft first, then the saved settings), or the starting volume. */
  const play = useCallback(
    async (id: string): Promise<void> => {
      const volume = assetVolume(draft, id) ?? assetVolume(getAudioSettings(), id) ?? DEFAULT_FILE_VOLUME;
      try {
        await playBeepSound({ kind: 'asset', assetId: id, volume });
      } catch {
        // A file that will not play is silent, as it is for a beep: there is nothing more to tell the player (E13).
      }
    },
    [draft],
  );

  return { state, estimate, remove, download, play };
}
