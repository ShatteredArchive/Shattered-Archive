import type { Request, Response } from 'express';

/** The one cookie this service sets: the hub token minted for this service, kept out of reach of page script. */
export const COOKIE_NAME = 'shattered_maps_token';

/** `Path=/api`: the browser sends it to the API only, never with the static editor files. */
const COOKIE_PATH = '/api';

export function readCookieToken(req: Pick<Request, 'headers'>): string | null {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const [rawName, ...rawValue] = part.trim().split('=');
    if (rawName !== COOKIE_NAME) continue;
    try {
      return decodeURIComponent(rawValue.join('=')) || null;
    } catch {
      return null; // a mangled value is no token, not a crash
    }
  }
  return null;
}

/** A bearer token in the Authorization header is accepted too, for scripts and the API checks; the cookie is what a browser sends. */
export function tokenFromRequest(req: Pick<Request, 'headers'>): string | null {
  const header = req.headers.authorization ?? '';
  if (header.startsWith('Bearer ')) {
    const bearer = header.slice('Bearer '.length).trim();
    if (bearer) return bearer;
  }
  return readCookieToken(req);
}

export function setTokenCookie(res: Response, token: string, expiresAt: string, secure: boolean, now: number = Date.now()): void {
  const parsed = Date.parse(expiresAt);
  const maxAge = Number.isNaN(parsed) ? 0 : Math.max(0, Math.floor((parsed - now) / 1000));
  const attrs = [`${COOKIE_NAME}=${encodeURIComponent(token)}`, `Path=${COOKIE_PATH}`, 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearTokenCookie(res: Response, secure: boolean): void {
  const attrs = [`${COOKIE_NAME}=`, `Path=${COOKIE_PATH}`, 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}
