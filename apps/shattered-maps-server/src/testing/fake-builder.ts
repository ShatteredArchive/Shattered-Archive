import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

/**
 * Test support: a local HTTP server that answers like the MUD Builder's read routes (`GET /api/areas`, `GET /api/areas/:file`) with
 * three invented areas (`town.are`, `hills.are`, `hidden.are`). Tests change what it says through `reply`, or stop it. Not shipped.
 */

export interface FakeArea {
  file: string;
  area: unknown;
}

export interface FakeReply {
  status?: number;
  /** Sent as JSON unless `raw` is set. */
  body?: unknown;
  raw?: string;
  headers?: Record<string, string>;
  delayMs?: number;
  /** Never answers (the connection stays open). */
  hang?: boolean;
  /** Sends the headers and part of the body, then drops the connection (`cutOff`) or goes quiet (`stall`). */
  cutOff?: boolean;
  stall?: boolean;
}

export interface FakeBuilder {
  url: string;
  areas: FakeArea[];
  /** Every request path the server saw, in order. */
  requests: string[];
  /** The most requests being answered at the same time. */
  maxInFlight: number;
  /** A hook that may answer a request itself; return `undefined` for the normal answer. */
  reply: (route: string) => FakeReply | undefined;
  stop: () => Promise<void>;
}

export const FIXTURE_AREAS: FakeArea[] = JSON.parse(fs.readFileSync(path.join(__dirname, 'builder-areas.fixture.json'), 'utf8')) as FakeArea[];

export async function startFakeBuilder(given: FakeArea[] = FIXTURE_AREAS): Promise<FakeBuilder> {
  const areas = [...given]; // a test may add to its own list without changing the shared fixture
  let inFlight = 0;
  const sockets = new Set<import('node:net').Socket>();
  const fake: FakeBuilder = {
    url: '',
    areas,
    requests: [],
    maxInFlight: 0,
    reply: () => undefined,
    stop: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
  const server = http.createServer((req, res) => {
    const route = req.url ?? '';
    fake.requests.push(route);
    inFlight++;
    fake.maxInFlight = Math.max(fake.maxInFlight, inFlight);
    res.on('close', () => {
      inFlight--;
    });
    const custom = fake.reply(route);
    const send = (reply: FakeReply) => {
      const go = () => {
        res.writeHead(reply.status ?? 200, { 'content-type': 'application/json', ...reply.headers });
        res.end(reply.raw ?? JSON.stringify(reply.body));
      };
      if (reply.hang) return;
      if (reply.cutOff || reply.stall) {
        res.writeHead(200, { 'content-type': 'application/json', 'content-length': '5000' });
        res.write('{"areas":[');
        if (reply.cutOff) setTimeout(() => res.destroy(), 10);
        return;
      }
      if (reply.delayMs) setTimeout(go, reply.delayMs);
      else go();
    };
    if (custom) return send(custom);
    if (route === '/api/areas') return send({ body: { areas: areas.map((a) => ({ file: a.file, name: a.file })) } });
    const match = /^\/api\/areas\/(.+)$/.exec(route);
    const found = match ? areas.find((a) => a.file === decodeURIComponent(match[1])) : undefined;
    if (found) return send({ body: { file: found.file, area: found.area, baseHash: 'hash' } });
    return send({ status: 404, body: { error: 'not found' } });
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return fake;
}
