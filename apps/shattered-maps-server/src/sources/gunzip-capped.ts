import { gunzip } from 'node:zlib';

/**
 * Inflates a gzip buffer and refuses to produce more than `maxBytes` (a small file that inflates to gigabytes would otherwise fill
 * the server's memory). Rejects with `too-large` for the cap and `not-gzip` for anything that is not a valid gzip stream.
 */
export function gunzipCapped(input: Buffer, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    gunzip(input, { maxOutputLength: maxBytes }, (error, output) => {
      if (!error) {
        resolve(output);
        return;
      }
      const code = (error as NodeJS.ErrnoException).code;
      reject(new Error(code === 'ERR_BUFFER_TOO_LARGE' ? 'too-large' : 'not-gzip'));
    });
  });
}
