import fs from 'node:fs';
import path from 'node:path';

import type { WorldId } from './worlds.js';

/**
 * Who saved what, one JSON line per stored change, in the data folder (account ids and usernames are Personal data: this file is
 * the one place they are written besides roles and flags, and nothing here goes to stdout). At the size cap the file moves to
 * `audit.1.jsonl`, replacing the one before it, so the folder never fills.
 *
 * A line that cannot be written is reported (without names) and does not undo the save: the map matters more than its trail.
 */

export const AUDIT_FILE = 'audit.jsonl';
export const AUDIT_ROTATED_FILE = 'audit.1.jsonl';
export const DEFAULT_AUDIT_MAX_BYTES = 5 * 1024 * 1024;

export interface AuditEntry {
  at: string;
  action: 'save' | 'import' | 'flag' | 'flag-resolve' | 'load' | 'replace' | 'publish' | 'decide' | 'grant' | 'bootstrap';
  /** Which world's copy or queue the line is about. A role change is service-wide and has none. */
  world?: WorldId;
  accountId: string;
  username: string;
  [detail: string]: unknown;
}

export class AuditLog {
  private readonly file: string;
  private readonly rotated: string;

  constructor(
    private readonly dataDir: string,
    private readonly maxBytes: number = DEFAULT_AUDIT_MAX_BYTES,
  ) {
    this.file = path.join(dataDir, AUDIT_FILE);
    this.rotated = path.join(dataDir, AUDIT_ROTATED_FILE);
  }

  append(entry: AuditEntry): void {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      if (fs.existsSync(this.file) && fs.statSync(this.file).size >= this.maxBytes) {
        fs.rmSync(this.rotated, { force: true });
        fs.renameSync(this.file, this.rotated);
      }
      fs.appendFileSync(this.file, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
    } catch (e) {
      console.error(`[maps-server] audit line not written (${(e as Error).message})`);
    }
  }
}
