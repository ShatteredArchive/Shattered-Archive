// apps/game-client/src/features/audio/audio-asset-files.ts
// The one way a stored sound file is deleted: the record goes, and so does the decoded copy the playback cache keeps, in the
// same call. Deleting through audio-asset-store directly would leave a deleted sound playing until the page reloads (LOCASSET-02).
import { deleteAudioAsset } from './audio-asset-store';
import { forgetDecodedAudio } from './audio-beep';

export async function removeAudioFile(assetId: string): Promise<void> {
  try {
    await deleteAudioAsset(assetId);
  } finally {
    // Also when storage refused the delete: forgetting a copy that is still valid only costs one more read on the next play.
    forgetDecodedAudio(assetId);
  }
}
