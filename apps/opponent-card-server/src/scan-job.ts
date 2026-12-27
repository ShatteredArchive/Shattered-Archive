// One scan at a time, with its progress. The status holds counts only, never a name or a path.

import type { ScanResult } from './store.js';

export interface ScanStatus {
  state: 'idle' | 'running' | 'done' | 'failed';
  done: number;
  total: number;
  finishedAt: string | null;
  result: ScanResult | null;
}

export class ScanJob {
  private current: ScanStatus = { state: 'idle', done: 0, total: 0, finishedAt: null, result: null };

  constructor(
    private readonly scan: (onProgress: (done: number, total: number) => void) => Promise<ScanResult>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  status(): ScanStatus {
    return { ...this.current };
  }

  /** Starts a scan unless one is running, and returns where it stands. */
  start(): ScanStatus {
    if (this.current.state === 'running') return this.status();
    this.current = { state: 'running', done: 0, total: 0, finishedAt: null, result: null };
    this.scan((done, total) => Object.assign(this.current, { done, total }))
      .then((result) => Object.assign(this.current, { state: 'done', result }))
      .catch(() => Object.assign(this.current, { state: 'failed' }))
      .finally(() => (this.current.finishedAt = this.now().toISOString()));
    return this.status();
  }
}
