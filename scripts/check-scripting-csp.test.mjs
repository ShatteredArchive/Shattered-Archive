// The game client runs user scripts, so its Content-Security-Policy is relaxed for 'unsafe-eval' and nothing else.
// It exists in three files that have to agree.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const FILES = {
  production: 'deploy/nginx/includes/security-headers-scripting.conf',
  dev: 'deploy/nginx/includes/security-headers-scripting-dev.conf',
  copilot: 'deploy/nginx/edge-copilot-csp.conf',
};

function policy(file) {
  const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const headers = [...text.matchAll(/^add_header Content-Security-Policy "([^"]+)"/gm)];
  assert.equal(headers.length, 1, `${file} sends one policy`);
  return headers[0][1];
}

function directives(value) {
  return new Map(
    value
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...sources]) => [name, sources]),
  );
}

for (const [name, file] of Object.entries(FILES)) {
  test(`the ${name} policy allows eval and no blob: scripts or workers`, () => {
    const found = directives(policy(file));
    assert.deepEqual(found.get('script-src'), ["'self'", "'unsafe-eval'"]);
    // Without a worker-src of its own, a worker is held to script-src.
    assert.equal(found.has('worker-src'), false);
    assert.equal(found.has('child-src'), false);
  });
}

test('the dev policy differs from production only in the site origin', () => {
  assert.equal(policy(FILES.dev), policy(FILES.production).replace('https://shatteredarchive.com', 'http://localhost:5000'));
});
