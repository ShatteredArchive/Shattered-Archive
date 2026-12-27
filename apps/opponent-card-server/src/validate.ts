// The one request body: a single name. Anything else is refused.

const NAME_RE = /^[A-Za-z][A-Za-z']{1,20}$/;

export function parseLookup(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  const name = (body as Record<string, unknown>).name;
  return keys.length === 1 && typeof name === 'string' && NAME_RE.test(name) ? name : null;
}
