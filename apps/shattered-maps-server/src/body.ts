import type { Request } from 'express';

import { badRequest, tooLarge } from './errors.js';

/**
 * A JSON request body read by hand, with the cap enforced as the bytes arrive. Express's own parser is not used: it would read the
 * whole body before the route can look at who is asking, and a declared length over the cap is refused before a byte is read.
 */

/** Refuses a request that SAYS its body is over the cap, before anyone is asked who they are. */
export function refuseDeclaredOversize(req: Pick<Request, 'headers'>, maxBytes: number): void {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLarge(`The request is larger than the ${maxBytes} byte limit.`);
}

export async function readJsonBody(req: Request, maxBytes: number): Promise<unknown> {
  refuseDeclaredOversize(req, maxBytes);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const piece = chunk as Buffer;
    size += piece.length;
    if (size > maxBytes) throw tooLarge(`The request is larger than the ${maxBytes} byte limit.`);
    chunks.push(piece);
  }
  if (size === 0) throw badRequest('empty-body', 'The request has no body.');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw badRequest('bad-json', 'The request body is not valid JSON.');
  }
}
