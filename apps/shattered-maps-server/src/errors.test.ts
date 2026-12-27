import { ApiError, badRequest, conflict, errorBody, forbidden, notFound, tooLarge, unauthorized, unavailable, unprocessable } from './errors.js';

describe('error helpers', () => {
  it.each([
    [badRequest('missing-base', 'm'), 400, 'missing-base'],
    [unauthorized(), 401, 'unauthorized'],
    [forbidden('needs-builder', 'm'), 403, 'needs-builder'],
    [notFound('no-such-flag', 'm'), 404, 'no-such-flag'],
    [conflict('stale', 'm'), 409, 'stale'],
    [tooLarge('m'), 413, 'too-large'],
    [unprocessable('bad-map', 'm'), 422, 'bad-map'],
    [unavailable('hub-down', 'm'), 503, 'hub-down'],
  ])('%#: status %i and code %s', (err, status, code) => {
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(status);
    expect(err.code).toBe(code);
  });

  it('gives the sign-in prompt by default and lets a caller reword it', () => {
    expect(unauthorized().message).toBe('Sign in to do that.');
    expect(unauthorized('Your session ended.').message).toBe('Your session ended.');
  });

  it('puts the extra fields into the body next to the code and message', () => {
    expect(errorBody(conflict('stale', 'The map moved on.', { revision: 7 }))).toEqual({ error: 'stale', message: 'The map moved on.', revision: 7 });
    expect(errorBody(badRequest('x', 'y'))).toEqual({ error: 'x', message: 'y' });
  });
});
