import type { Response } from 'express';

import { COOKIE_NAME, clearTokenCookie, readCookieToken, setTokenCookie, tokenFromRequest } from './cookies.js';

const req = (headers: Record<string, string>) => ({ headers });
const res = () => {
  const set: Record<string, string> = {};
  return { set, setHeader: (k: string, v: string) => void (set[k] = v) } as unknown as Response & { set: Record<string, string> };
};

describe('readCookieToken', () => {
  it('finds the token among other cookies, decoded', () => {
    expect(readCookieToken(req({ cookie: `a=1; ${COOKIE_NAME}=${encodeURIComponent('tok=en/1')}; b=2` }))).toBe('tok=en/1');
  });

  it('gives null for no cookie header, another cookie, an empty value, and a mangled value', () => {
    expect(readCookieToken(req({}))).toBeNull();
    expect(readCookieToken(req({ cookie: 'other=1' }))).toBeNull();
    expect(readCookieToken(req({ cookie: `${COOKIE_NAME}=` }))).toBeNull();
    expect(readCookieToken(req({ cookie: `${COOKIE_NAME}=%E0%A4%A` }))).toBeNull();
  });
});

describe('tokenFromRequest', () => {
  it('prefers a bearer token, falls back to the cookie, and ignores an empty bearer', () => {
    expect(tokenFromRequest(req({ authorization: 'Bearer abc', cookie: `${COOKIE_NAME}=cookie` }))).toBe('abc');
    expect(tokenFromRequest(req({ cookie: `${COOKIE_NAME}=cookie` }))).toBe('cookie');
    expect(tokenFromRequest(req({ authorization: 'Bearer   ', cookie: `${COOKIE_NAME}=cookie` }))).toBe('cookie');
    expect(tokenFromRequest(req({ authorization: 'Basic xyz' }))).toBeNull();
  });
});

describe('setTokenCookie and clearTokenCookie', () => {
  it('sets an HttpOnly, SameSite=Lax cookie scoped to /api, Secure on request, with the lifetime left', () => {
    const r = res();
    setTokenCookie(r, 'a b', '2026-12-25T01:00:00Z', true, Date.parse('2026-12-25T00:00:00Z'));
    expect(r.set['Set-Cookie']).toBe(`${COOKIE_NAME}=a%20b; Path=/api; HttpOnly; SameSite=Lax; Max-Age=3600; Secure`);
  });

  it('leaves out Secure when not asked, and never gives a negative or unparsable lifetime', () => {
    const past = res();
    setTokenCookie(past, 't', '2020-01-01T00:00:00Z', false, Date.parse('2026-12-25T00:00:00Z'));
    expect(past.set['Set-Cookie']).toBe(`${COOKIE_NAME}=t; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0`);
    const junk = res();
    setTokenCookie(junk, 't', 'not a date', false);
    expect(junk.set['Set-Cookie']).toContain('Max-Age=0');
  });

  it('clears with Max-Age=0 on the same path', () => {
    const r = res();
    clearTokenCookie(r, true);
    expect(r.set['Set-Cookie']).toBe(`${COOKIE_NAME}=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0; Secure`);
    const plain = res();
    clearTokenCookie(plain, false);
    expect(plain.set['Set-Cookie']).not.toContain('Secure');
  });
});
