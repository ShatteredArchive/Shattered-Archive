// apps/game-client/src/features/storedFiles/downloadBlob.ts
// Hands a blob to the browser as a file download (an object URL and a clicked link, released straight away).

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
