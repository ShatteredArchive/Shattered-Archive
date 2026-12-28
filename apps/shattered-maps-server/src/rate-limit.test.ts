import express, { type NextFunction, type Request, type Response } from 'express';
import type { AddressInfo } from 'node:net';

import { ApiError, errorBody } from './errors.js';
import { WORLD_ACTIONS_PER_MINUTE, worldActionLimiter } from './rate-limit.js';

async function serve(limit?: number) {
  const app = express();
  app.post('/act', worldActionLimiter(limit), (_req, res) => void res.json({ ok: true }));
  app.use((err: ApiError, _req: Request, res: Response, _next: NextFunction) => void res.status(err.status).json(errorBody(err)));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/act`;
  return { post: () => fetch(url, { method: 'POST' }), close: () => new Promise((done) => server.close(done)) };
}

describe('the world action limiter', () => {
  it('answers 429 with the API error shape once a caller is past the limit', async () => {
    const s = await serve(2);
    expect((await s.post()).status).toBe(200);
    expect((await s.post()).status).toBe(200);
    const refused = await s.post();
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: 'too-many-requests', message: 'Too many requests. Wait a minute and try again.' });
    await s.close();
  });

  it('is generous unless told otherwise', async () => {
    const s = await serve();
    const first = await s.post();
    expect(WORLD_ACTIONS_PER_MINUTE).toBeGreaterThanOrEqual(600);
    expect(first.headers.get('ratelimit-policy')).toContain(`q=${WORLD_ACTIONS_PER_MINUTE}`);
    await s.close();
  });
});
