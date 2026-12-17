import { readFileSync } from 'node:fs';
import path from 'node:path';

import { containsSoh, SohGate, SOH_MAX_SUPPRESS_MS } from './soh-gate.js';

type Payload = unknown;

type Step = {
  op?: 'end' | 'query';
  eventType?: string;
  connectionId?: string;
  advanceMs?: number;
  payload?: Payload;
  revive?: boolean;
  expectDrop?: boolean;
  /** What `gate.isOpen(connectionId)` answers after the step. */
  expectOpen?: boolean;
};

type Scenario = {
  name: string;
  options?: { enabled?: boolean; sohToggleEventTypes?: string[]; maxSuppressMs?: number | string };
  steps: Step[];
};

type ContainsCase = { name: string; payload: Payload; expect: boolean; revive?: boolean };

const cases = JSON.parse(readFileSync(path.join(__dirname, 'soh-gate.cases.json'), 'utf8')) as {
  containsSoh: ContainsCase[];
  scenarios: Scenario[];
};

/** `{"$bytes":[..]}` in the shared fixture stands for a Uint8Array (JSON cannot hold one). */
function revive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(revive);
  if (typeof value === 'object' && value !== null) {
    const rec = value as Record<string, unknown>;
    if (Array.isArray(rec.$bytes)) return Uint8Array.from(rec.$bytes as number[]);
    return Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, revive(v)]));
  }
  return value;
}

describe('containsSoh', () => {
  it.each(cases.containsSoh)('$name', ({ payload, expect: expected, revive: needsRevive }) => {
    expect(containsSoh(needsRevive ? revive(payload) : payload)).toBe(expected);
  });

  it('treats a Node Buffer like any other Uint8Array', () => {
    expect(containsSoh(Buffer.from([104, 1]))).toBe(true);
    expect(containsSoh(Buffer.from('plain'))).toBe(false);
    expect(containsSoh({ data: Buffer.from([1]) })).toBe(true);
  });

  it('does not look inside a DataView or a Uint16Array (only byte arrays are scanned)', () => {
    expect(containsSoh(new Uint16Array([1]))).toBe(false);
    expect(containsSoh(new DataView(new Uint8Array([1]).buffer))).toBe(false);
  });
});

describe('SohGate (shared scenarios)', () => {
  it.each(cases.scenarios)('$name', (scenario) => {
    const clock = { t: 1_000_000 };
    const raw = scenario.options ?? {};
    const gate = new SohGate({
      enabled: raw.enabled ?? true,
      sohToggleEventTypes: raw.sohToggleEventTypes,
      maxSuppressMs: raw.maxSuppressMs === 'NaN' ? Number.NaN : (raw.maxSuppressMs as number | undefined),
      now: () => clock.t,
    });

    scenario.steps.forEach((step, index) => {
      clock.t += step.advanceMs ?? 0;
      const open = () => ({ step: index, open: gate.isOpen(step.connectionId) });
      const wantOpen = { step: index, open: step.expectOpen };
      if (step.op === 'end') {
        gate.endConnection(step.connectionId as string);
        if (step.expectOpen !== undefined) expect(open()).toEqual(wantOpen);
        return;
      }
      if (step.op === 'query') {
        expect(open()).toEqual(wantOpen);
        return;
      }
      const payload = step.revive ? revive(step.payload) : step.payload;
      // Asking before the record must not change what the record gets (isOpen only ever removes an entry shouldDrop would remove).
      gate.isOpen(step.connectionId);
      const dropped = gate.shouldDrop(step.eventType ?? 'x', payload, step.connectionId);
      // The step number is in the message so a failure points at the record, not just the scenario.
      expect({ step: index, dropped }).toEqual({ step: index, dropped: step.expectDrop });
      if (step.expectOpen !== undefined) expect(open()).toEqual(wantOpen);
    });
  });
});

describe('SohGate (behaviour that is not a sequence of records)', () => {
  it('exports the 5 minute ceiling the server and the clients share', () => {
    expect(SOH_MAX_SUPPRESS_MS).toBe(300_000);
  });

  it('uses the real clock when none is injected', () => {
    jest.useFakeTimers({ now: new Date('2026-12-15T00:00:00Z') });
    try {
      const gate = new SohGate({ enabled: true });
      expect(gate.shouldDrop('x', { data: '\u0001' })).toBe(true);
      jest.setSystemTime(new Date('2026-12-15T00:04:59Z'));
      expect(gate.shouldDrop('x', { data: 'hidden' })).toBe(true);
      jest.setSystemTime(new Date('2026-12-15T00:05:00Z'));
      expect(gate.shouldDrop('x', { data: 'visible' })).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('lets a custom detector decide what a SOH is', () => {
    const gate = new SohGate({ enabled: true, containsSohFn: (p) => p === 'MARK' });
    expect(gate.shouldDrop('x', 'MARK')).toBe(true);
    expect(gate.shouldDrop('x', '\u0001 is not special here')).toBe(true);
    expect(gate.shouldDrop('x', 'MARK')).toBe(true);
    expect(gate.shouldDrop('x', 'visible')).toBe(false);
  });

  it('treats an empty allowlist as no allowlist', () => {
    const gate = new SohGate({ enabled: true, sohToggleEventTypes: [] });
    expect(gate.shouldDrop('anything', { data: '\u0001' })).toBe(true);
  });
});
