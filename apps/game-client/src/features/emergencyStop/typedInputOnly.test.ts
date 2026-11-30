// The stop is for the player's typing only (RUNLOOP-08): no script, delayed command or program send may set it off.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { startSessionGate } from '../connection/sessionGate';
import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import { UserScriptRuntime } from '../userScripts/userScriptRuntime';
import { isEmergencyStopHeld, resetEmergencyStopForTests } from './emergencyStop';

const SRC = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.(test|d)\.tsx?$/.test(name) ? [path] : [];
  });
}

it('is engaged and matched from the typed-input hook alone', () => {
  const callers = sourceFiles(SRC)
    .filter((path) => !path.startsWith(__dirname))
    .filter((path) => /\b(engageEmergencyStop|matchEmergencyStop)\b/.test(readFileSync(path, 'utf8')))
    .map((path) => relative(SRC, path).split('\\').join('/'));

  expect(callers).toEqual(['hooks/useGameCommand.ts']);
});

it('passes the binding straight through every script and program send, holding nothing', () => {
  jest.useFakeTimers();
  resetEmergencyStopForTests();
  const sent: string[] = [];
  const stops = [
    startSessionGate(),
    ListenEvent<{ cmd: string }>('shatteredarchive:send-command', (p) => sent.push(p.cmd), { key: 'typedInputOnly::send' }),
  ];
  DispatchEvent('game:remote-server:open', { host: 'mud.example', port: 4000 });
  const runtime = new UserScriptRuntime({} as never);

  runtime.executeAlias('~~flee');
  runtime.scheduleDoAfter(10, 'world', '~~');
  runtime.scheduleDoAfter(10, 'alias', '~~');
  DispatchEvent('shatteredarchive:send-command', { cmd: '~~' });
  jest.advanceTimersByTime(100);

  expect(sent).toEqual(['~~flee', '~~', '~~', '~~']);
  expect(isEmergencyStopHeld()).toBe(false);

  DispatchEvent('game:remote-server:close', {});
  for (const stop of stops) stop();
  jest.useRealTimers();
});
