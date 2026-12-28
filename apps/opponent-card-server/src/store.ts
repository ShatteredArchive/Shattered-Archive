// What each log file gave, kept in the private data folder so a scan reads only new and changed files, and the cards built
// from it. Both hold character names: the folder is never committed and nothing here is logged.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ArenaExtractor } from './fights/arena.js';
import { combineFights, type Card } from './fights/combine.js';
import { FightExtractor, type Fight } from './fights/extract.js';
import { RULES_VERSION } from './fights/limits.js';
import { listLogFiles, type LogFile, type LogRoots } from './sources/list-files.js';
import { readLogLines, type ReadStats } from './sources/read-lines.js';

interface FileEntry {
  size: number;
  mtimeMs: number;
  fights: Fight[];
}

interface Index {
  rulesVersion: number;
  files: Record<string, FileEntry>;
}

export interface ScanResult extends ReadStats {
  files: number;
  read: number;
  unreadable: number;
  cards: number;
}

export interface StoredCard extends Card {
  updatedAt: string;
}

/** Saved part way, so a scan that is stopped carries on where it was. */
const SAVE_EVERY = 25;

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch {
    // missing or half-written: rebuilt by the next scan
    return null;
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await writeFile(`${file}.tmp`, JSON.stringify(value));
  await rename(`${file}.tmp`, file);
}

export class CardStore {
  private cards = new Map<string, StoredCard>();

  private constructor(
    private readonly dataDir: string,
    private readonly now: () => Date,
    private readonly read: typeof readLogLines,
  ) {}

  static async open(
    dataDir: string,
    now: () => Date = () => new Date(),
    read: typeof readLogLines = readLogLines,
  ): Promise<CardStore> {
    await mkdir(dataDir, { recursive: true });
    const store = new CardStore(dataDir, now, read);
    const saved = await readJson<StoredCard[]>(path.join(dataDir, 'cards.json'));
    // a card saved before it held what was absorbed is from older rules: absent until the next scan makes it again
    store.cards = new Map((saved ?? []).filter((card) => card.absorbed).map((card) => [card.name.toLowerCase(), card]));
    return store;
  }

  names(): string[] {
    return [...this.cards.values()].map((card) => card.name);
  }

  lookup(name: string): StoredCard | null {
    return this.cards.get(name.toLowerCase()) ?? null;
  }

  async scan(roots: LogRoots, onProgress: (done: number, total: number) => void): Promise<ScanResult> {
    const indexFile = path.join(this.dataDir, 'index.json');
    const saved = await readJson<Index>(indexFile);
    const known = saved?.rulesVersion === RULES_VERSION ? saved.files : {};
    const found = await listLogFiles(roots);
    const index: Index = { rulesVersion: RULES_VERSION, files: {} };
    const result: ScanResult = { files: found.length, read: 0, unreadable: 0, badRecords: 0, cards: 0 };
    const unchanged = (file: LogFile): boolean =>
      known[file.path]?.size === file.size && known[file.path]?.mtimeMs === file.mtimeMs;
    for (const file of found) if (unchanged(file)) index.files[file.path] = known[file.path];

    let done = Object.keys(index.files).length;
    onProgress(done, found.length);
    for (const file of found) {
      if (unchanged(file)) continue;
      const extractor = file.kind === 'arena' ? new ArenaExtractor() : new FightExtractor();
      const fights: Fight[] = [];
      try {
        await this.read(
          file.path,
          file.kind,
          (line) => {
            fights.push(...extractor.push(line));
          },
          result,
        );
        fights.push(...extractor.flush());
        index.files[file.path] = { size: file.size, mtimeMs: file.mtimeMs, fights };
        result.read++;
      } catch {
        // left out of the index, so the next scan tries it again
        result.unreadable++;
      }
      onProgress(++done, found.length);
      if (result.read > 0 && result.read % SAVE_EVERY === 0) await writeJson(indexFile, index);
    }
    await writeJson(indexFile, index);
    result.cards = await this.rebuild(index);
    return result;
  }

  private async rebuild(index: Index): Promise<number> {
    const byName = new Map<string, Fight[]>();
    for (const entry of Object.values(index.files))
      for (const fight of entry.fights) {
        const key = fight.name.toLowerCase();
        byName.set(key, [...(byName.get(key) ?? []), fight]);
      }
    const updatedAt = this.now().toISOString();
    this.cards = new Map(
      [...byName].map(([key, fights]) => [key, { ...combineFights(fights)!, updatedAt }] as const),
    );
    await writeJson(path.join(this.dataDir, 'cards.json'), [...this.cards.values()]);
    return this.cards.size;
  }
}
