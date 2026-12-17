import { inputLine, loginLine, rawLine, viewJsonl } from '../testing/worldFixtures';
import { ActionRecorder } from './actionRecorder';

const T0 = Date.parse('2026-12-10T13:00:00Z');

const connectLine = (at: number, host: string, port: number): string =>
  JSON.stringify({ type: 'game:remote-server:connect', subtype: '', level: 'info', timestamp: new Date(at).toISOString(), payload: { host, port } });
const closedLine = (at: number): string =>
  JSON.stringify({ type: 'game:server:connection:client-closed', subtype: '', level: 'info', timestamp: new Date(at).toISOString(), payload: { code: 1001, reason: '' } });
const note = (at: number): string =>
  JSON.stringify({ type: '[game-server] Listening on port', subtype: '', level: 'info', timestamp: new Date(at).toISOString(), payload: { port: 31000 } });

async function record(lines: string[]) {
  const recorder = new ActionRecorder();
  for (const line of lines) await recorder.line(line);
  await recorder.finish();
  return recorder;
}

const hall = (at: number): string[] => viewJsonl(at, { title: 'Hall', gmcpExits: ['N'], exitWords: ['north'] });

describe('ActionRecorder: the DSL player\'s commands from an offline log', () => {
  it('records each command after the login with its room and lines, and keeps nothing typed before it', async () => {
    const recorder = await record([
      note(T0),
      connectLine(T0 + 1, 'dsl-mud.org', 4000),
      inputLine(T0 + 2, 'Quartz-X'),
      inputLine(T0 + 3, 'a-password-example'),
      loginLine(T0 + 4, 'Quartz-X'),
      ...hall(T0 + 5),
      inputLine(T0 + 6, 'say hello'),
      rawLine(T0 + 7, 'Quartz-X says hello.\r\n'),
    ]);
    expect(recorder.steps).toHaveLength(1);
    const [step] = recorder.steps;
    expect(step).toMatchObject({ index: 0, world: 'dsl', command: 'say hello' });
    expect(step!.expected.lines.join('\n')).toContain('<name> says hello.');
    expect(JSON.stringify(recorder.steps)).not.toMatch(/Quartz-X|a-password-example/);
    expect(recorder.counters.recorded).toBe(1);
    expect(recorder.counters.connections).toEqual({ 'dsl-mud.org:4000': 1 });
  });

  it('records nothing from a connection to the Simulacrum or any other target', async () => {
    const recorder = await record([
      connectLine(T0, 'localhost', 31000),
      loginLine(T0 + 1, 'Zztrainee'),
      ...hall(T0 + 2),
      inputLine(T0 + 3, 'look'),
      closedLine(T0 + 4),
    ]);
    expect(recorder.steps).toEqual([]);
    expect(recorder.counters.recorded).toBe(0);
    expect(Object.keys(recorder.counters.connections)).toEqual(['localhost:31000']);
  });

  it('numbers the steps across connections and ends one connection at its close or at the next connect', async () => {
    const recorder = await record([
      connectLine(T0, 'dsl-mud.org', 4000),
      loginLine(T0 + 1, 'Quartz-X'),
      inputLine(T0 + 2, 'look'),
      closedLine(T0 + 3),
      inputLine(T0 + 4, 'after-close-example'),
      connectLine(T0 + 5, 'dsl-mud.org', 4000),
      loginLine(T0 + 6, 'Quartz-X'),
      inputLine(T0 + 7, 'inventory'),
      connectLine(T0 + 8, 'dsl-mud.org', 4000),
      loginLine(T0 + 9, 'Quartz-X'),
      inputLine(T0 + 10, 'score'),
    ]);
    expect(recorder.steps.map((s) => [s.index, s.command])).toEqual([[0, 'look'], [1, 'inventory'], [2, 'score']]);
    expect(recorder.counters.recorded).toBe(3);
  });

  it('hands the records to the pipeline in batches without losing a step', async () => {
    const filler = Array.from({ length: 2100 }, (_, i) => rawLine(T0 + 10 + i, `line ${i}\r\n`));
    const recorder = await record([connectLine(T0, 'dsl-mud.org', 4000), loginLine(T0 + 1, 'Quartz-X'), inputLine(T0 + 2, 'look'), ...filler, inputLine(T0 + 5000, 'score')]);
    expect(recorder.steps.map((s) => s.command)).toEqual(['look', 'score']);
    expect(recorder.steps[0]!.expected.lines).toContain('line 0');
  });

  it('ends a connection whose records fill the last batch exactly, with nothing left to hand over', async () => {
    const filler = Array.from({ length: 1997 }, (_, i) => rawLine(T0 + 10 + i, `line ${i}\r\n`));
    const recorder = await record([connectLine(T0, 'dsl-mud.org', 4000), loginLine(T0 + 1, 'Quartz-X'), inputLine(T0 + 2, 'look'), ...filler]);
    expect(recorder.steps.map((s) => s.command)).toEqual(['look']);
  });

  it('skips records that are not game records and an empty log records nothing', async () => {
    expect((await record([])).steps).toEqual([]);
    const recorder = await record([connectLine(T0, 'dsl-mud.org', 4000), loginLine(T0 + 1, 'Quartz-X'), note(T0 + 2), inputLine(T0 + 3, 'look')]);
    expect(recorder.steps.map((s) => s.command)).toEqual(['look']);
  });

  it('records nothing from a connection that never logged in (only a name and a password were typed)', async () => {
    const recorder = await record([connectLine(T0, 'dsl-mud.org', 4000), inputLine(T0 + 1, 'look')]);
    expect(recorder.steps).toEqual([]);
  });
});
