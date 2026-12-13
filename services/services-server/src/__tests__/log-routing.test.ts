import { connectTarget, isSandboxTarget, parseTargets } from '../log-routing.js';

describe('parseTargets', () => {
  it('reads a comma-separated host:port list, folding case and trimming', () => {
    expect(parseTargets(' Simulacrum-Server.shatteredarchive.dev:65001 , localhost:4000')).toEqual(['simulacrum-server.shatteredarchive.dev:65001', 'localhost:4000']);
  });

  it('drops entries that are not host:port or whose port is out of range, and an absent value is no target', () => {
    expect(parseTargets('nohost, :4000, host:0, host:70000, host:abc, ok:1')).toEqual(['ok:1']);
    expect(parseTargets(undefined)).toEqual([]);
    expect(parseTargets('')).toEqual([]);
  });
});

describe('isSandboxTarget', () => {
  const targets = ['localhost:4000', 'simulacrum-server.shatteredarchive.dev:65001'];

  it('matches host and port together, ignoring case and a numeric string port', () => {
    expect(isSandboxTarget('LocalHost', 4000, targets)).toBe(true);
    expect(isSandboxTarget('simulacrum-server.shatteredarchive.dev', '65001', targets)).toBe(true);
  });

  it('is false for the production game, another port of a sandbox host, and values that are not a host and a port', () => {
    expect(isSandboxTarget('dsl-mud.org', 4000, targets)).toBe(false);
    expect(isSandboxTarget('localhost', 4001, targets)).toBe(false);
    expect(isSandboxTarget(undefined, 4000, targets)).toBe(false);
    expect(isSandboxTarget('  ', 4000, targets)).toBe(false);
    expect(isSandboxTarget('localhost', 'x', targets)).toBe(false);
    expect(isSandboxTarget('localhost', 4000, [])).toBe(false);
  });
});

describe('connectTarget', () => {
  it('returns the host and port of a connect message', () => {
    expect(connectTarget('{"type":"connect","host":"dsl-mud.org","port":4000}')).toEqual({ host: 'dsl-mud.org', port: 4000 });
  });

  it('is undefined for another message type, invalid JSON, and JSON that is not an object', () => {
    expect(connectTarget('{"type":"data","data":"look"}')).toBeUndefined();
    expect(connectTarget('not json')).toBeUndefined();
    expect(connectTarget('null')).toBeUndefined();
    expect(connectTarget('7')).toBeUndefined();
  });
});
