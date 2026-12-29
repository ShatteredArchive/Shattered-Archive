import fs from 'node:fs';
import path from 'node:path';

import { SUBMISSION_LIMITS, readSubmission, type MapSubmission } from '@shatteredarchive/shattered-maps-core';

import { unavailable } from './errors.js';

/**
 * Player submissions waiting for review. They arrive as files the sync job writes into `<dir>/inbox/` (mounted read only here) and leave as
 * answers in `<dir>/outbox/`, which the same job sends back to the site. This server only remembers what was decided, per world, in
 * `submissions.json` in the world's data folder; a decided submission is never offered again, and a missing answer is written again.
 */

export const DECISIONS_FILE = 'submissions.json';
/** A file name the sync job makes; nothing else is opened. */
const FILE_NAME = /^[a-f0-9]{32}\.json$/;
/** The submission's own cap, plus room for the envelope around it. */
const MAX_FILE_BYTES = SUBMISSION_LIMITS.bytes + 4096;

export interface InboxEntry {
  id: string;
  /** A code for the sender, never an account id. */
  submitter: string;
  createdAt: string;
  submission: MapSubmission;
}

export interface Inbox {
  entries: InboxEntry[];
  /** File names that could not be read as a submission; they are left where they are. */
  unreadable: string[];
}

export interface Decided {
  status: 'accepted' | 'rejected';
  reason: string;
  /** The reviewer's account id: kept here, never sent out. */
  by: string;
  at: string;
}

function readEntry(file: string, name: string): InboxEntry {
  if (fs.statSync(file).size > MAX_FILE_BYTES) throw new Error('too large');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  const { id, submitter, createdAt } = raw;
  if (id !== name.slice(0, -5) || typeof submitter !== 'string' || submitter.length > 64 || typeof createdAt !== 'string' || createdAt.length > 40) throw new Error('bad envelope');
  const read = readSubmission(raw.submission);
  if (!read.ok) throw new Error(read.reason);
  return { id, submitter, createdAt, submission: read.value };
}

export function readInbox(dir: string): Inbox {
  const inbox = path.join(dir, 'inbox');
  let names: string[];
  try {
    names = fs.readdirSync(inbox);
  } catch (error) {
    // the job has not run yet; anything else (a mount that cannot be listed) is said out loud
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { entries: [], unreadable: [] };
    throw unavailable('inbox-unreadable', 'The submissions folder cannot be read.');
  }
  const out: Inbox = { entries: [], unreadable: [] };
  for (const name of names.filter((n) => n.endsWith('.json')).sort()) {
    if (!FILE_NAME.test(name)) {
      out.unreadable.push(name.slice(0, 80));
      continue;
    }
    try {
      out.entries.push(readEntry(path.join(inbox, name), name));
    } catch {
      out.unreadable.push(name);
    }
  }
  out.entries.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return out;
}

function writeByRename(file: string, text: string): void {
  const tmp = `${file}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export function readDecisions(worldDataDir: string): Record<string, Decided> {
  const file = path.join(worldDataDir, DECISIONS_FILE);
  if (!fs.existsSync(file)) return {};
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { decisions?: Record<string, Decided> };
    if (typeof raw.decisions !== 'object' || raw.decisions === null) throw new Error('no decisions');
    return raw.decisions;
  } catch {
    // never taken for "nothing decided yet": that would offer decided submissions again and overwrite the record
    throw unavailable('decisions-unreadable', 'The record of decided submissions cannot be read. It has not been changed; the host needs to look at it.');
  }
}

export function recordDecision(worldDataDir: string, id: string, decided: Decided): void {
  writeByRename(path.join(worldDataDir, DECISIONS_FILE), JSON.stringify({ version: 1, decisions: { ...readDecisions(worldDataDir), [id]: decided } }));
}

/** Writes the answer the sync job sends, unless the job already has it (waiting in the outbox, or sent). */
export function writeOutcome(dir: string, id: string, decided: Decided): void {
  const file = path.join(dir, 'outbox', `${id}.json`);
  if (fs.existsSync(file) || fs.existsSync(path.join(dir, 'outbox', 'sent', `${id}.json`))) return;
  writeByRename(file, JSON.stringify({ id, status: decided.status, reason: decided.reason }));
}
