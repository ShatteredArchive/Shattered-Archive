// The request bodies: a single name, or the start of one. Anything else is refused.

const NAME_RE = /^[A-Za-z][A-Za-z']{1,20}$/;

const PREFIX_RE = /^[A-Za-z][A-Za-z']{1,20}$/;

function only(body: unknown, key: string, shape: RegExp): string | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const value = (body as Record<string, unknown>)[key];
  return Object.keys(body).length === 1 && typeof value === 'string' && shape.test(value) ? value : null;
}

export const parseLookup = (body: unknown): string | null => only(body, 'name', NAME_RE);
/** At least two letters: one matches too many names to be worth offering. */
export const parsePrefix = (body: unknown): string | null => only(body, 'prefix', PREFIX_RE);
