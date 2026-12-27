/**
 * A hand-written fake of the parts of IndexedDB the app's stores use, for jsdom tests (jsdom has none and the repo has
 * no `fake-indexeddb`). It is not a complete implementation: open with an upgrade, transactions over several stores
 * with rollback on abort, object stores with a string or array `keyPath`, get / put / delete (a key or a key range) /
 * getAll (with a count), `IDBKeyRange.bound` and the IndexedDB key order. Callbacks run in later macrotasks, like the
 * real thing, so a test awaits the store's promises.
 *
 * Failure injection (the reason this exists): an open that fails, an open that is blocked by another tab, a request
 * that fails (for example with a quota error, which aborts its transaction and rolls it back), and a version-change
 * notice to every open connection.
 *
 * Stored values are copied through JSON, so a test cannot change stored data by keeping a reference to it, and only
 * JSON-safe values (no Blob) can be stored.
 */

type Key = number | string | Key[];

export interface FakeErrorSpec {
  name: string;
  message?: string;
}

export interface FakeRequestMatch {
  /** `get`, `put`, `delete` or `getAll`. */
  op?: string;
  store?: string;
}

export interface FakeIndexedDbController {
  /** The next `indexedDB.open` fails with this error. */
  failNextOpen(error?: FakeErrorSpec): void;
  /** The next open fires `blocked` and stays pending until `unblock()`. */
  blockNextOpen(): void;
  unblock(): void;
  /** The next request that matches fails with this error; its transaction aborts and is rolled back. */
  failNextRequest(match: FakeRequestMatch, error: FakeErrorSpec): void;
  /** Fire `versionchange` on every open connection (another tab wants to upgrade). */
  versionChange(): void;
  /** Close every open connection WITHOUT telling its owner, as a browser can between two calls. */
  dropConnections(): void;
  /** The next transaction is aborted by the browser with no error to report (storage cleared, for example). */
  abortNextTransaction(): void;
  /** The next transaction passes every request, then fails when it is committed (how a full disk usually shows up). */
  failNextCommit(error: FakeErrorSpec): void;
  /** Connections that were opened and not closed. */
  readonly openConnections: number;
  /** Calls to `indexedDB.open` so far. */
  readonly opens: number;
  /** The stored values of a store, in key order. */
  rows(dbName: string, storeName: string): unknown[];
  uninstall(): void;
}

// ---- keys ---------------------------------------------------------------------------------------------------------

function rank(key: Key): number {
  if (typeof key === 'number') return 1;
  if (typeof key === 'string') return 3;
  return 5;
}

function compareKeys(a: Key, b: Key): number {
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (typeof a === 'number' || typeof a === 'string') return a < (b as typeof a) ? -1 : a > (b as typeof a) ? 1 : 0;
  const other = b as Key[];
  for (let i = 0; i < Math.min(a.length, other.length); i += 1) {
    const c = compareKeys(a[i], other[i]);
    if (c !== 0) return c;
  }
  return Math.sign(a.length - other.length);
}

function readPath(value: Record<string, unknown>, path: string): Key {
  return value[path] as Key;
}

class FakeKeyRange {
  constructor(
    readonly lower: Key | undefined,
    readonly upper: Key | undefined,
    readonly lowerOpen: boolean,
    readonly upperOpen: boolean,
  ) {}

  static bound(lower: Key, upper: Key, lowerOpen = false, upperOpen = false): FakeKeyRange {
    return new FakeKeyRange(lower, upper, lowerOpen, upperOpen);
  }

  includes(key: Key): boolean {
    if (this.lower !== undefined) {
      const c = compareKeys(key, this.lower);
      if (c < 0 || (c === 0 && this.lowerOpen)) return false;
    }
    if (this.upper !== undefined) {
      const c = compareKeys(key, this.upper);
      if (c > 0 || (c === 0 && this.upperOpen)) return false;
    }
    return true;
  }
}

function matches(query: unknown, key: Key): boolean {
  if (query === undefined || query === null) return true;
  if (query instanceof FakeKeyRange) return query.includes(key);
  return compareKeys(query as Key, key) === 0;
}

// ---- data ---------------------------------------------------------------------------------------------------------

interface Entry {
  key: Key;
  value: Record<string, unknown>;
}

class StoreData {
  entries = new Map<string, Entry>();

  /** A store made with no `keyPath` keeps its keys out of line: `put(value, key)`. */
  constructor(readonly keyPath: string | string[] | undefined) {}

  keyOf(value: Record<string, unknown>, explicit?: Key): Key {
    if (this.keyPath === undefined) return explicit as Key;
    return Array.isArray(this.keyPath) ? this.keyPath.map((p) => readPath(value, p)) : readPath(value, this.keyPath);
  }

  sorted(): Entry[] {
    return [...this.entries.values()].sort((a, b) => compareKeys(a.key, b.key));
  }
}

class DatabaseData {
  stores = new Map<string, StoreData>();

  constructor(public version: number) {}
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function makeError(spec: FakeErrorSpec): Error {
  const error = new Error(spec.message ?? spec.name);
  error.name = spec.name;
  return error;
}

// ---- requests, transactions, stores, connections ---------------------------------------------------------------------

interface Handlers {
  onsuccess: ((event?: unknown) => void) | null;
  onerror: ((event?: unknown) => void) | null;
}

class FakeRequest implements Handlers {
  onsuccess: ((event?: unknown) => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;
  result: unknown = undefined;
  error: unknown = null;
}

class FakeTransaction {
  oncomplete: (() => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;
  onabort: (() => void) | null = null;
  error: unknown = null;

  private pending = 0;
  private finished = false;
  private readonly inFlight = new Set<FakeRequest>();
  private readonly snapshots = new Map<StoreData, Map<string, Entry>>();

  constructor(
    private readonly ctl: Controller,
    private readonly db: FakeDatabase,
    private readonly storeNames: string[],
    readonly mode: string,
  ) {
    for (const name of storeNames) {
      const data = db.data.stores.get(name);
      if (!data) throw makeError({ name: 'NotFoundError', message: `no store ${name}` });
      this.snapshots.set(data, new Map(data.entries));
    }
    if (ctl.takeSilentAbort()) setTimeout(() => this.rollback(), 0);
    this.scheduleFinish();
  }

  objectStore(name: string): FakeObjectStore {
    const data = this.db.data.stores.get(name);
    if (!this.storeNames.includes(name) || !data)
      throw makeError({ name: 'NotFoundError', message: `no store ${name}` });
    return new FakeObjectStore(this.ctl, this, name, data);
  }

  abort(): void {
    if (this.finished) throw makeError({ name: 'InvalidStateError' });
    this.rollback();
  }

  /** Queue a request: `run` executes in a later macrotask, then the request's callback fires. */
  enqueue(op: string, storeName: string, run: () => unknown): FakeRequest {
    const request = new FakeRequest();
    this.pending += 1;
    this.inFlight.add(request);
    setTimeout(() => {
      if (this.finished) return;
      this.inFlight.delete(request);
      const injected = this.ctl.takeRequestFailure(op, storeName);
      try {
        if (injected) throw makeError(injected);
        request.result = run();
        request.onsuccess?.({ target: request });
      } catch (err) {
        request.error = err;
        this.error = err;
        request.onerror?.({ target: request, preventDefault: () => undefined });
        this.onerror?.({ target: request });
        this.rollback();
        return;
      }
      this.pending -= 1;
      this.scheduleFinish();
    }, 0);
    return request;
  }

  private scheduleFinish(): void {
    setTimeout(() => {
      if (this.finished || this.pending > 0) return;
      const commitFailure = this.ctl.takeCommitFailure();
      if (commitFailure) {
        this.error = makeError(commitFailure);
        this.rollback();
        return;
      }
      this.finished = true;
      this.oncomplete?.();
    }, 0);
  }

  private rollback(): void {
    if (this.finished) return;
    this.finished = true;
    for (const [data, entries] of this.snapshots) data.entries = entries;
    // Requests still waiting are cancelled: each reports an AbortError, as in a browser.
    for (const request of this.inFlight) {
      request.error = makeError({ name: 'AbortError' });
      request.onerror?.({ target: request, preventDefault: () => undefined });
      this.onerror?.({ target: request });
    }
    this.inFlight.clear();
    this.onabort?.();
  }
}

class FakeObjectStore {
  constructor(
    private readonly ctl: Controller,
    private readonly tx: FakeTransaction,
    private readonly name: string,
    private readonly data: StoreData,
  ) {}

  get(key: Key): FakeRequest {
    return this.tx.enqueue('get', this.name, () => {
      const entry = [...this.data.entries.values()].find((e) => compareKeys(e.key, key) === 0);
      return entry ? clone(entry.value) : undefined;
    });
  }

  put(value: Record<string, unknown>, explicitKey?: Key): FakeRequest {
    this.requireWritable();
    const copy = clone(value);
    if ([this.data.keyOf(copy, explicitKey)].flat().some((part) => part === undefined))
      throw makeError({ name: 'DataError' });
    return this.tx.enqueue('put', this.name, () => {
      const key = this.data.keyOf(copy, explicitKey);
      this.data.entries.set(JSON.stringify(key), { key, value: copy });
      return key;
    });
  }

  delete(query: Key | FakeKeyRange): FakeRequest {
    this.requireWritable();
    return this.tx.enqueue('delete', this.name, () => {
      for (const [id, entry] of [...this.data.entries]) {
        if (matches(query, entry.key)) this.data.entries.delete(id);
      }
      return undefined;
    });
  }

  getAll(query?: Key | FakeKeyRange | null, count?: number): FakeRequest {
    return this.tx.enqueue('getAll', this.name, () => {
      const found = this.data
        .sorted()
        .filter((e) => matches(query, e.key))
        .map((e) => clone(e.value));
      return count === undefined ? found : found.slice(0, count);
    });
  }

  private requireWritable(): void {
    if (this.tx.mode === 'readonly') throw makeError({ name: 'ReadOnlyError' });
  }
}

class FakeDatabase {
  onversionchange: (() => void) | null = null;
  onclose: (() => void) | null = null;
  private open = true;
  private upgrading = false;

  constructor(
    private readonly ctl: Controller,
    readonly name: string,
    readonly data: DatabaseData,
  ) {}

  get version(): number {
    return this.data.version;
  }

  get objectStoreNames(): { contains(name: string): boolean } {
    return { contains: (name: string) => this.data.stores.has(name) };
  }

  beginUpgrade(): void {
    this.upgrading = true;
  }

  endUpgrade(): void {
    this.upgrading = false;
  }

  createObjectStore(name: string, options?: { keyPath?: string | string[] }): { createIndex(): void } {
    if (!this.upgrading) throw makeError({ name: 'InvalidStateError', message: 'not in an upgrade' });
    this.data.stores.set(name, new StoreData(options?.keyPath));
    // Indexes can be declared (the equipment store declares one) but not queried.
    return { createIndex: () => undefined };
  }

  transaction(names: string | string[], mode: string = 'readonly'): FakeTransaction {
    if (!this.open) throw makeError({ name: 'InvalidStateError', message: 'connection closed' });
    return new FakeTransaction(this.ctl, this, Array.isArray(names) ? names : [names], mode);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.ctl.connectionClosed(this);
  }
}

class FakeOpenRequest {
  onsuccess: ((event?: unknown) => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;
  onblocked: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
  result: unknown = undefined;
  error: unknown = null;
}

// ---- the controller and the factory ---------------------------------------------------------------------------------

class Controller implements FakeIndexedDbController {
  private readonly databases = new Map<string, DatabaseData>();
  private readonly connections = new Set<FakeDatabase>();
  private openFailure: FakeErrorSpec | null = null;
  private silentAbort = false;
  private commitFailure: FakeErrorSpec | null = null;
  private blockNext = false;
  private blocked: Array<() => void> = [];
  private requestFailures: Array<{ match: FakeRequestMatch; error: FakeErrorSpec }> = [];
  private openCount = 0;
  private previousIdb: unknown;
  private previousRange: unknown;

  get openConnections(): number {
    return this.connections.size;
  }

  get opens(): number {
    return this.openCount;
  }

  failNextOpen(error: FakeErrorSpec = { name: 'UnknownError', message: 'open failed' }): void {
    this.openFailure = error;
  }

  blockNextOpen(): void {
    this.blockNext = true;
  }

  unblock(): void {
    const waiting = this.blocked;
    this.blocked = [];
    waiting.forEach((proceed) => proceed());
  }

  failNextRequest(match: FakeRequestMatch, error: FakeErrorSpec): void {
    this.requestFailures.push({ match, error });
  }

  versionChange(): void {
    [...this.connections].forEach((c) => c.onversionchange?.());
  }

  abortNextTransaction(): void {
    this.silentAbort = true;
  }

  failNextCommit(error: FakeErrorSpec): void {
    this.commitFailure = error;
  }

  takeCommitFailure(): FakeErrorSpec | null {
    const wanted = this.commitFailure;
    this.commitFailure = null;
    return wanted;
  }

  takeSilentAbort(): boolean {
    const wanted = this.silentAbort;
    this.silentAbort = false;
    return wanted;
  }

  dropConnections(): void {
    [...this.connections].forEach((c) => {
      c.onclose = null;
      c.close();
    });
  }

  rows(dbName: string, storeName: string): unknown[] {
    return (
      this.databases
        .get(dbName)
        ?.stores.get(storeName)
        ?.sorted()
        .map((e) => clone(e.value)) ?? []
    );
  }

  takeRequestFailure(op: string, storeName: string): FakeErrorSpec | null {
    const at = this.requestFailures.findIndex(
      (f) =>
        (f.match.op === undefined || f.match.op === op) && (f.match.store === undefined || f.match.store === storeName),
    );
    if (at < 0) return null;
    return this.requestFailures.splice(at, 1)[0].error;
  }

  connectionClosed(db: FakeDatabase): void {
    this.connections.delete(db);
    db.onclose?.();
  }

  open(name: string, version = 1): FakeOpenRequest {
    this.openCount += 1;
    const request = new FakeOpenRequest();

    const proceed = () => {
      let data = this.databases.get(name);
      const needsUpgrade = !data || data.version < version;
      if (!data) {
        data = new DatabaseData(version);
        this.databases.set(name, data);
      }
      const db = new FakeDatabase(this, name, data);
      request.result = db;
      if (needsUpgrade) {
        data.version = version;
        db.beginUpgrade();
        request.onupgradeneeded?.();
        db.endUpgrade();
      }
      this.connections.add(db);
      request.onsuccess?.({ target: request });
    };

    setTimeout(() => {
      if (this.openFailure) {
        request.error = makeError(this.openFailure);
        this.openFailure = null;
        request.onerror?.({ target: request });
        return;
      }
      if (this.blockNext) {
        this.blockNext = false;
        this.blocked.push(proceed);
        request.onblocked?.();
        return;
      }
      proceed();
    }, 0);
    return request;
  }

  install(): void {
    const scope = globalThis as unknown as { indexedDB?: unknown; IDBKeyRange?: unknown };
    this.previousIdb = scope.indexedDB;
    this.previousRange = scope.IDBKeyRange;
    scope.indexedDB = { open: (name: string, version?: number) => this.open(name, version) };
    scope.IDBKeyRange = FakeKeyRange;
  }

  uninstall(): void {
    const scope = globalThis as unknown as { indexedDB?: unknown; IDBKeyRange?: unknown };
    if (this.previousIdb === undefined) delete scope.indexedDB;
    else scope.indexedDB = this.previousIdb;
    if (this.previousRange === undefined) delete scope.IDBKeyRange;
    else scope.IDBKeyRange = this.previousRange;
  }
}

/** Install the fake as `indexedDB` and `IDBKeyRange`; call `uninstall()` (an `afterEach`) to remove it. */
export function installFakeIndexedDb(): FakeIndexedDbController {
  const controller = new Controller();
  controller.install();
  return controller;
}
