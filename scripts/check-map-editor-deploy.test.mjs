// Guards for the map editor host (map-editor.shatteredarchive.dev): the two compose files, the two hand-mirrored nginx trees and the
// server image must agree. Nothing here starts a container; it reads the files. Run by `pnpm test:guards`.
//
// Why a test: a service missing from SERVICE_REGISTRY has its key pruned on the next hub restart (sign-in then fails for no visible
// reason), an HTTPS block that drifts from the HTTP one answers differently on the two schemes (the gap that once 404'd an
// https:// subdomain), and a registry URI that does not byte-match the one the server sends is refused by the hub.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

const HOST = 'map-editor.shatteredarchive.dev';
const REDIRECT = `https://${HOST}/api/sso/callback`;
const DEV_COMPOSE = 'deploy/docker-compose.shattered-archive-experimental.yml';
const PROD_COMPOSE = 'deploy/docker-compose.yml';
const HTTP_TREE = 'deploy/nginx/edge-subdomains.conf';
const HTTPS_TREE = 'deploy/nginx/includes/tls-dev.conf';

/** The text of each top-level `server { ... }` block (braces counted, comments ignored). */
function serverBlocks(text) {
  const blocks = [];
  const re = /^server\s*\{/gm;
  let m;
  while ((m = re.exec(text))) {
    let depth = 0;
    let i = m.index + m[0].length - 1;
    for (; i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}' && --depth === 0) break;
    }
    blocks.push(text.slice(m.index, i + 1));
  }
  return blocks;
}

const escapeRegExp = (s) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
const editorBlock = (rel) => {
  const found = serverBlocks(read(rel)).filter((b) => new RegExp(`^\\s*server_name\\s+${escapeRegExp(HOST)};`, 'm').test(b));
  assert.equal(found.length, 1, `${rel} must hold exactly one server block for ${HOST}`);
  return found[0];
};

/** The block without what legitimately differs between the HTTP and HTTPS trees (port, certificates, the scheme sent upstream) and without comments. */
const comparable = (block) =>
  block
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !/^listen\s/.test(l) && !/^ssl_certificate/.test(l) && !/^proxy_set_header X-Forwarded-Proto /.test(l))
    .join('\n');

/** The text of a compose service: its `  name:` line up to the next service, top-level key or banner. */
function composeService(rel, name) {
  const lines = read(rel).split('\n');
  const start = lines.findIndex((l) => l === `  ${name}:`);
  assert.ok(start >= 0, `${rel} has no service ${name}`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^ {2}[A-Za-z0-9_-]+:\s*$/.test(lines[i]) || /^\S/.test(lines[i]) || /^ {2}#{10,}/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

const registryUris = (rel) => {
  const text = read(rel);
  const at = text.indexOf('"shattered-maps-server"');
  assert.ok(at >= 0, `${rel}: SERVICE_REGISTRY has no "shattered-maps-server" entry`);
  const body = text.slice(at, text.indexOf('}', at));
  return [...body.matchAll(/"(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
};

for (const rel of [DEV_COMPOSE, PROD_COMPOSE]) {
  test(`${rel}: the server is declared in SERVICE_REGISTRY with the redirect URI the server sends (E28)`, () => {
    assert.deepEqual(registryUris(rel), [REDIRECT]);
  });

  test(`${rel}: the server service has the data volume, the key mount, PUBLIC_URL and the port`, () => {
    const svc = composeService(rel, 'shattered-maps-server');
    assert.match(svc, /dockerfile: deploy\/shattered-maps-server\.Dockerfile/);
    assert.match(svc, /shattered-maps-data:\/data/);
    assert.match(svc, /\.\.\/apps\/shattered-maps-server\/secrets:\/secrets:ro/);
    assert.match(svc, new RegExp(`PUBLIC_URL: "https://${escapeRegExp(HOST)}"`));
    assert.match(svc, /PORT: "22000"/);
    assert.match(svc, /SERVICE_PRIVATE_KEY_PATH: "\/secrets\/shattered-service\.key"/);
    assert.match(read(rel), /^volumes:[\s\S]*^ {2}shattered-maps-data:\s*$/m, `${rel} must declare the shattered-maps-data volume`);
  });

  test(`${rel}: the edge container answers to ${HOST}`, () => {
    assert.ok(read(rel).includes(`- ${HOST}`), `${rel}: no network alias for ${HOST}`);
  });

  test(`${rel}: the client container the editor page comes from exists`, () => {
    assert.match(composeService(rel, 'shattered-maps-client'), /dockerfile: deploy\/shattered-maps-client\.Dockerfile/);
  });
}

for (const rel of [DEV_COMPOSE, PROD_COMPOSE]) {
  test(`${rel}: the server reads its DSL folder (production read-only, the dev machine writable by default) and the Builder by the stack's own alias`, () => {
    const svc = composeService(rel, 'shattered-maps-server');
    assert.match(svc, /DSL_WORLD_MAP_DIR: "\/world-map"/);
    // Production mounts the published folder read-only, always. The dev machine mounts its two DSL folders writable unless the shell says ro (publish A3, E27).
    if (rel === PROD_COMPOSE) assert.match(svc, /:\/world-map:ro"/, 'the published folder is mounted read-only');
    else assert.match(svc, /:\/world-map:\$\{SHATTERED_MAPS_DSL_WORLD_MAP_MODE:-rw\}"/, 'the DSL staging folder is writable by default on the dev machine');
    assert.match(svc, /BUILDER_URL: "http:\/\/mud-builder-server\.shatteredarchive\.dev:61000"/);
    const compose = read(rel);
    assert.ok(compose.includes('- mud-builder-server.shatteredarchive.dev'), `${rel}: no network alias for the Builder`);
    assert.match(composeService(rel, 'mud-builder-server'), /PORT: "61000"/);
  });
}

test('the dev stack leaves the Arkane mirror out, the production stack mounts only the published folder and names no machine (LOCAL-02, LOCAL-05, E17)', () => {
  const dev = composeService(DEV_COMPOSE, 'shattered-maps-server');
  const prod = composeService(PROD_COMPOSE, 'shattered-maps-server');
  assert.match(dev, /SANDBOX_WITHHOLD: "arkane_\*,lesserimpact\.are"/);
  assert.match(dev, /SHATTERED_MAPS_DSL_WORLD_MAP:-C:\/Projects\/DSL\/GameLogs\/ShatteredArchive\/Docker\/copilot-server\/world-map\/audited\}:\/world-map:/, 'the dev default is the folder the local DSL site serves');
  assert.ok(!/SHATTERED_MAPS_DSL_WORLD_MAP|audited/i.test(prod), 'the audited folder and its variable never appear in production');
  assert.match(prod, /SHATTERED_MAPS_DSL_PUBLISHED:-\.\.\/apps\/shattered-maps-server\/world-map\}:\/world-map:ro"/);
  assert.ok(!/SANDBOX_WITHHOLD: "[^"]/.test(prod), 'an entry with no matching file refuses the load: production sets none');
  for (const [name, svc] of [['dev', dev], ['production', prod]]) {
    // the dev stack names this machine's DSL folders, like its other mounts (the log folders); production names no machine at all
    if (name === 'production') assert.ok(!/(^|[\s"'])[A-Za-z]:[\\/]/.test(svc), `${name}: no drive letter path`);
    assert.ok(!/\b(?:10|127|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+(?:\.\d+)?\b/.test(svc.replace('127.0.0.1:22000:22000', '').replace(/127\.0\.0\.1:22000/g, '')), `${name}: no private address`);
  }
});

test('the production compose never sets FREE_PLACEMENT: positions between cells are switched on per environment by the owner, readers first (free-placement E11)', () => {
  // The flag lets a save carry positions with two decimals. A map saved that way is refused whole by any older reader, so it is turned on
  // only once the game client, the phone and the site read decimals, and only on the host the owner chooses. The default stays off.
  const prod = composeService(PROD_COMPOSE, 'shattered-maps-server');
  assert.ok(!/FREE_PLACEMENT/.test(prod), 'FREE_PLACEMENT must not appear in the production server service');
  assert.ok(!/FREE_PLACEMENT/.test(read(PROD_COMPOSE)), 'FREE_PLACEMENT must not appear anywhere in the production compose');
});

test('publishing from the editor is on by default on the dev machine, into its two DSL folders only, and never exists in production (publish A3, E7, E8, E27)', () => {
  // A publish writes the folder the local DSL site serves and the DSL repository's release folder, so both mounts are writable. The defaults name only
  // those two folders and can be turned off from the shell. Production publishes through the owner's own deploy, never this route.
  const dev = composeService(DEV_COMPOSE, 'shattered-maps-server');
  assert.match(dev, /DSL_WORLD_MAP_PUBLISH: "\$\{SHATTERED_MAPS_DSL_PUBLISH:-true\}"/, 'the flag defaults to on and the shell can turn it off');
  assert.match(dev, /DSL_WORLD_MAP_RELEASE_DIR: "\/world-map-release"/, 'the release folder is named');
  assert.ok(!/DSL_WORLD_MAP_PUBLISH: "true"/.test(dev), 'the flag is never hard-set on');
  const mounts = dev.split('\n').filter((l) => /:\/world-map(-release)?:/.test(l));
  assert.equal(mounts.length, 2, 'the dev server mounts exactly the staging and the release folder');
  const [staging, release] = mounts;
  assert.match(staging, /SHATTERED_MAPS_DSL_WORLD_MAP:-C:\/Projects\/DSL\/GameLogs\/ShatteredArchive\/Docker\/copilot-server\/world-map\/audited\}:\/world-map:\$\{SHATTERED_MAPS_DSL_WORLD_MAP_MODE:-rw\}"/);
  assert.match(release, /SHATTERED_MAPS_DSL_WORLD_MAP_RELEASE:-C:\/Projects\/DSL\/Server\/Server\.Web\.Public\/wwwroot\/data\/world-map\}:\/world-map-release:\$\{SHATTERED_MAPS_DSL_WORLD_MAP_MODE:-rw\}"/);
  const prodText = read(PROD_COMPOSE);
  assert.ok(!/DSL_WORLD_MAP_PUBLISH|DSL_WORLD_MAP_RELEASE|world-map-release|SHATTERED_MAPS_DSL_PUBLISH\b|SHATTERED_MAPS_DSL_WORLD_MAP_MODE/.test(prodText), 'production never names the publish flag, the release folder or a writable mode');
  const prodMounts = composeService(PROD_COMPOSE, 'shattered-maps-server').split('\n').filter((l) => l.includes(':/world-map'));
  assert.ok(prodMounts.length > 0 && prodMounts.every((l) => /:\/world-map:ro"/.test(l)), 'production mounts the folder read-only, and only that way');
  const envFile = path.join(root, 'deploy/.env');
  if (fs.existsSync(envFile)) {
    assert.ok(!/SHATTERED_MAPS_DSL_PUBLISH\b|SHATTERED_MAPS_DSL_WORLD_MAP_MODE|SHATTERED_MAPS_DSL_WORLD_MAP_RELEASE/.test(fs.readFileSync(envFile, 'utf8')), 'the switches live in the shell, never in deploy/.env');
  }
});

test('the default folder of the mounts is git-ignored and keeps only its placeholder', () => {
  const ignore = read('.gitignore');
  assert.ok(ignore.includes('apps/shattered-maps-server/world-map/*\n!apps/shattered-maps-server/world-map/.gitkeep'));
  assert.ok(fs.existsSync(path.join(root, 'apps/shattered-maps-server/world-map/.gitkeep')));
});

test('the production compose does not mount the dev-only maps. template (E28)', () => {
  assert.ok(!/edge-maps\.conf:/.test(read(PROD_COMPOSE)), 'edge-maps.conf is dev only: no mount of it in the production compose');
  assert.ok(read(DEV_COMPOSE).includes('./nginx/edge-maps.conf'), 'the dev compose still serves maps.shatteredarchive.dev');
});

test('the HTTP and HTTPS nginx trees carry the same map-editor block, brotli guard first (E29)', () => {
  const http = editorBlock(HTTP_TREE);
  const https = editorBlock(HTTPS_TREE);
  for (const [name, block] of [['HTTP', http], ['HTTPS', https]]) {
    const first = block.split('\n').find((l) => l.trim() && !l.trim().startsWith('#') && !l.startsWith('server'));
    assert.match(first, /content_encoding .*return 415/, `${name} block must open with the brotli guard`);
  }
  assert.match(http, /listen 80;/);
  assert.match(https, /listen 443 ssl;/);
  assert.match(https, /ssl_certificate\s+\/etc\/nginx\/certs\/shatteredarchive\.dev\.pem;/);
  assert.equal(comparable(http), comparable(https));
});

const MAP_ROUTE = /location ~ \^\/api\/worlds\/\(([a-z|]+)\)\/map\$ \{[\s\S]*?\n {2}\}/;
const SOURCE_ROUTES = /location ~ \^\/api\/worlds\/\(([a-z|]+)\)\/\(load\|replace\|replace\/preview\)\$ \{[\s\S]*?\n {2}\}/;

test('the map-editor block caps bodies: the map of a world above the server cap, the source actions and everything else at 64k (E6)', () => {
  const block = editorBlock(HTTP_TREE);
  const exact = block.match(MAP_ROUTE)[0];
  const rest = block.match(/location \/api\/ \{[\s\S]*?\n {2}\}/)[0];
  const mib = Number(exact.match(/client_max_body_size (\d+)m;/)[1]);
  const defaultCap = Number(/DEFAULT_MAX_MAP_BYTES\s*=\s*(\d+)\s*\*\s*1024\s*\*\s*1024/.exec(read('apps/shattered-maps-server/src/config.ts'))?.[1]);
  assert.ok(defaultCap > 0, 'config.ts must define DEFAULT_MAX_MAP_BYTES as N * 1024 * 1024');
  assert.ok(mib > defaultCap, `nginx allows ${mib} MiB, the server's default cap is ${defaultCap} MiB`);
  assert.match(rest, /client_max_body_size 64k;/);
  assert.ok(!block.includes('location = /api/map'), 'the single-world route is gone: it would 404 behind a 96m cap for nothing');
  assert.ok(block.indexOf('/map$ {') < block.indexOf('location /api/'), 'the map route is listed before the plain prefix');
  assert.ok(block.indexOf('replace/preview)$ {') < block.indexOf('location /api/'), 'the source actions are listed before the plain prefix');
});

test('the nginx patterns name exactly the server worlds, and the source actions wait longer than the server does (E16)', () => {
  const worlds = [...read('apps/shattered-maps-server/src/worlds.ts').matchAll(/\{ id: '([a-z]+)', name: /g)].map((m) => m[1]);
  assert.deepEqual(worlds, ['dsl', 'sandbox'], 'worlds.ts is the list the patterns mirror');
  const maxSource = Number(/MAX_SOURCE_TIMEOUT_MS = (\d+)_(\d+)/.exec(read('apps/shattered-maps-server/src/config.ts')).slice(1, 3).join(''));
  assert.ok(maxSource >= 1000, 'config.ts must define MAX_SOURCE_TIMEOUT_MS');
  for (const rel of [HTTP_TREE, HTTPS_TREE]) {
    const block = editorBlock(rel);
    assert.equal(block.match(MAP_ROUTE)[1], worlds.join('|'), `${rel}: map route worlds`);
    const actions = block.match(SOURCE_ROUTES);
    assert.equal(actions[1], worlds.join('|'), `${rel}: source action worlds`);
    assert.match(actions[0], /client_max_body_size 64k;/);
    const seconds = Number(actions[0].match(/proxy_read_timeout (\d+);/)[1]);
    assert.ok(seconds * 1000 > maxSource, `${rel}: nginx waits ${seconds} s, the server may take ${maxSource / 1000} s`);
    assert.match(actions[0], /proxy_send_timeout 120;/);
  }
});

test('every rate-limit zone the map-editor blocks use is declared once, before the TLS include', () => {
  const http = read(HTTP_TREE);
  for (const zone of ['maps_read', 'maps_write']) {
    assert.equal([...http.matchAll(new RegExp(`limit_req_zone\\s+\\S+\\s+zone=${zone}:`, 'g'))].length, 1, `${zone} declared once`);
    assert.ok(http.indexOf(`zone=${zone}:`) < http.indexOf('include /etc/nginx/includes/${NGINX_TLS_INCLUDE_FILE}'), `${zone} declared above the TLS include`);
    for (const rel of [HTTP_TREE, HTTPS_TREE]) assert.ok(editorBlock(rel).includes(`limit_req zone=${zone} `), `${rel} uses ${zone}`);
  }
});

test('the hosts scripts add the editor host', () => {
  for (const rel of ['deploy/scripts/add-hosts.ps1', 'deploy/scripts/add-hosts.sh']) assert.ok(read(rel).includes(`127.0.0.1 ${HOST}`), `${rel} lacks ${HOST}`);
});

test('the server image: pinned digests, merc-area then the core built before the server, non-root, data folder (E30)', () => {
  const docker = read('deploy/shattered-maps-server.Dockerfile');
  const froms = docker.split('\n').filter((l) => l.startsWith('FROM '));
  assert.equal(froms.length, 2);
  for (const l of froms) assert.match(l, /@sha256:[0-9a-f]{64}/, `unpinned: ${l}`);
  assert.equal(new Set(froms.map((l) => l.split(' ')[1])).size, 1, 'build and runtime use the same digest');
  assert.match(docker, /ENV COREPACK_ENABLE_STRICT=1/);
  assert.match(docker, /npm install -g corepack@\d+\.\d+\.\d+/);
  const runs = docker.split('\n').filter((l) => l.startsWith('RUN '));
  assert.equal(runs[0], 'RUN apk --no-cache upgrade');
  const at = (s) => docker.indexOf(s);
  assert.ok(at('--filter @shatteredarchive/merc-area build') > 0);
  assert.ok(at('--filter @shatteredarchive/merc-area build') < at('--filter @shatteredarchive/shattered-maps-core build'));
  assert.ok(at('--filter @shatteredarchive/shattered-maps-core build') < at('--filter @shatteredarchive/shattered-maps-server... build'));
  assert.match(docker, /^USER node$/m);
  assert.match(docker, /chown node:node \/data/);
  assert.match(docker, /ENV DATA_DIR=\/data/);
  assert.match(docker, /CMD \["node", "apps\/shattered-maps-server\/dist\/index\.js"\]/);
});

test('every Dockerfile manifest list matches the workspace projects (E29)', () => {
  const run = spawnSync(process.execPath, [path.join(root, 'scripts/check-workspace-manifests.mjs')], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
});
