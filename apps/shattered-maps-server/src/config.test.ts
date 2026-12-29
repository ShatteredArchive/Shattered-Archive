import fs from 'node:fs';
import path from 'node:path';

import { DEFAULT_MAX_MAP_BYTES, DEFAULT_PORT, DEFAULT_SOURCE_TIMEOUT_MS, SERVICE_NAME, loadConfig } from './config.js';

describe('loadConfig', () => {
  it('runs with no environment at all', () => {
    const config = loadConfig({});
    expect(config).toMatchObject({
      serviceName: SERVICE_NAME,
      port: DEFAULT_PORT,
      cookieSecure: false,
      maxMapBytes: DEFAULT_MAX_MAP_BYTES,
      trustProxy: 1,
    });
    expect(config.dataDir).toBe(path.resolve('./data'));
    expect(config.authServerUrl).toBeUndefined();
    expect(config.servicePrivateKeyPath).toBeUndefined();
  });

  it('starts with no source configured: no folder, no Builder, nothing withheld, the default deadline (E23)', () => {
    const config = loadConfig({});
    expect(config.dslWorldMapDir).toBeUndefined();
    expect(config.builderUrl).toBeUndefined();
    expect(config.sandboxWithhold).toEqual([]);
    expect(config.sourceTimeoutMs).toBe(DEFAULT_SOURCE_TIMEOUT_MS);
  });

  it('reads the source settings: a folder, the Builder URL, a trimmed and de-duplicated withhold list, a deadline', () => {
    const config = loadConfig({ DSL_WORLD_MAP_DIR: '/world-map', BUILDER_URL: 'http://builder.example.test:61000/', SANDBOX_WITHHOLD: ' one.are, two.are ,,one.are, arkane_*', SOURCE_TIMEOUT_MS: '5000' });
    expect(config.dslWorldMapDir).toBe(path.resolve('/world-map'));
    expect(config.builderUrl).toBe('http://builder.example.test:61000');
    expect(config.sandboxWithhold).toEqual(['one.are', 'two.are', 'arkane_*']);
    expect(config.sourceTimeoutMs).toBe(5000);
    expect(loadConfig({ DSL_WORLD_MAP_DIR: '   ' }).dslWorldMapDir).toBeUndefined();
    expect(loadConfig({ SANDBOX_WITHHOLD: ' , ' }).sandboxWithhold).toEqual([]);
  });

  it.each([['SOURCE_TIMEOUT_MS', '10'], ['SOURCE_TIMEOUT_MS', '200000'], ['SOURCE_TIMEOUT_MS', 'slow'], ['SANDBOX_WITHHOLD', '../x.are'], ['SANDBOX_WITHHOLD', 'a/b.are'], ['SANDBOX_WITHHOLD', 'a\\b.are'], ['SANDBOX_WITHHOLD', '..'], ['SANDBOX_WITHHOLD', '*'], ['SANDBOX_WITHHOLD', 'a*b*'], ['SANDBOX_WITHHOLD', 'a**'], ['SANDBOX_WITHHOLD', '*a'], ['SANDBOX_WITHHOLD', '../a*'], ['SANDBOX_WITHHOLD', 'a/*'], ['SANDBOX_WITHHOLD', '.'], ['SANDBOX_WITHHOLD', 'x'.repeat(201)], ['SANDBOX_WITHHOLD', 'a\u0000b'], ['BUILDER_URL', 'not a url']])(
    'refuses %s=%s and names the variable',
    (name, value) => {
      expect(() => loadConfig({ [name]: value })).toThrow(name);
    },
  );

  it('refuses a withhold list of more than 200 names', () => {
    const many = Array.from({ length: 201 }, (_, i) => `f${i}.are`).join(',');
    expect(() => loadConfig({ SANDBOX_WITHHOLD: many })).toThrow('SANDBOX_WITHHOLD');
  });

  it('reads the process environment when none is given', () => {
    const before = process.env.PORT;
    process.env.PORT = '22222';
    try {
      expect(loadConfig().port).toBe(22222);
    } finally {
      if (before === undefined) delete process.env.PORT;
      else process.env.PORT = before;
    }
  });

  it('reads every setting and trims trailing slashes off URLs', () => {
    const config = loadConfig({
      PORT: '22001',
      DATA_DIR: '/srv/maps',
      AUTH_SERVER_URL: 'http://auth-server:62000/',
      AUTH_SERVER_PUBLIC_URL: 'https://auth.example.test//',
      SERVICE_PRIVATE_KEY_PATH: '/run/secrets/key',
      PUBLIC_URL: 'https://map-editor.example.test/',
      MAX_MAP_BYTES: '2048',
      TRUST_PROXY: '2',
    });
    expect(config).toMatchObject({
      port: 22001,
      authServerUrl: 'http://auth-server:62000',
      authServerPublicUrl: 'https://auth.example.test',
      servicePrivateKeyPath: '/run/secrets/key',
      publicUrl: 'https://map-editor.example.test',
      maxMapBytes: 2048,
      trustProxy: 2,
    });
    expect(config.dataDir).toBe(path.resolve('/srv/maps'));
  });

  it('makes the cookie Secure from an https PUBLIC_URL, and lets COOKIE_SECURE decide either way', () => {
    expect(loadConfig({ PUBLIC_URL: 'https://x.test' }).cookieSecure).toBe(true);
    expect(loadConfig({ PUBLIC_URL: 'http://127.0.0.1:22000' }).cookieSecure).toBe(false);
    expect(loadConfig({ PUBLIC_URL: 'https://x.test', COOKIE_SECURE: 'false' }).cookieSecure).toBe(false);
    expect(loadConfig({ PUBLIC_URL: 'http://x.test', COOKIE_SECURE: 'true' }).cookieSecure).toBe(true);
  });

  it('turns proxy trust off only when asked', () => {
    expect(loadConfig({ TRUST_PROXY: 'false' }).trustProxy).toBe(false);
    expect(loadConfig({ TRUST_PROXY: 'junk' }).trustProxy).toBe(1);
  });

  it.each([['MAX_MAP_BYTES', '10'], ['MAX_MAP_BYTES', '1.5'], ['MAX_MAP_BYTES', 'lots'], ['MAX_MAP_BYTES', '999999999999'], ['PORT', '0'], ['PORT', '70000']])(
    'refuses %s=%s',
    (name, value) => {
      expect(() => loadConfig({ [name]: value })).toThrow(name);
    },
  );

  it('keeps free placement off unless FREE_PLACEMENT is exactly true (E11)', () => {
    expect(loadConfig({}).freePlacement).toBe(false);
    for (const raw of ['', 'false', 'TRUE', '1', 'yes', ' true']) expect(loadConfig({ FREE_PLACEMENT: raw }).freePlacement).toBe(false);
    expect(loadConfig({ FREE_PLACEMENT: 'true' }).freePlacement).toBe(true);
  });

  it('turns publishing on only for the exact value true, and only with a folder to publish into (E10)', () => {
    const dir = { DSL_WORLD_MAP_DIR: '/world-map' };
    expect(loadConfig({}).dslPublishEnabled).toBe(false);
    expect(loadConfig(dir).dslPublishEnabled).toBe(false);
    for (const raw of ['', 'false', 'TRUE', '1', 'yes', ' true']) expect(loadConfig({ ...dir, DSL_WORLD_MAP_PUBLISH: raw }).dslPublishEnabled).toBe(false);
    expect(loadConfig({ ...dir, DSL_WORLD_MAP_PUBLISH: 'true' }).dslPublishEnabled).toBe(true);
    expect(loadConfig({ DSL_WORLD_MAP_PUBLISH: 'true' }).dslPublishEnabled).toBe(false);
    expect(loadConfig({ DSL_WORLD_MAP_PUBLISH: 'true', DSL_WORLD_MAP_DIR: '   ' }).dslPublishEnabled).toBe(false);
  });

  it('reads the release folder only with the switch on, and refuses the same folder as the source (E24)', () => {
    const base = { DSL_WORLD_MAP_DIR: '/world-map', DSL_WORLD_MAP_PUBLISH: 'true' };
    expect(loadConfig(base).dslReleaseDir).toBeUndefined();
    expect(loadConfig({ ...base, DSL_WORLD_MAP_RELEASE_DIR: '  ' }).dslReleaseDir).toBeUndefined();
    expect(loadConfig({ ...base, DSL_WORLD_MAP_RELEASE_DIR: '/release' }).dslReleaseDir).toBe(path.resolve('/release'));
    expect(loadConfig({ ...base, DSL_WORLD_MAP_PUBLISH: 'false', DSL_WORLD_MAP_RELEASE_DIR: '/release' }).dslReleaseDir).toBeUndefined();
    expect(loadConfig({ DSL_WORLD_MAP_PUBLISH: 'true', DSL_WORLD_MAP_RELEASE_DIR: '/release' }).dslReleaseDir).toBeUndefined();
    expect(() => loadConfig({ ...base, DSL_WORLD_MAP_RELEASE_DIR: '/world-map/' })).toThrow('DSL_WORLD_MAP_RELEASE_DIR must be a different folder from DSL_WORLD_MAP_DIR');
  });

  it('refuses a URL setting that is not an http or https URL', () => {
    expect(() => loadConfig({ AUTH_SERVER_URL: 'not a url' })).toThrow('AUTH_SERVER_URL is not a URL');
    expect(() => loadConfig({ PUBLIC_URL: 'ftp://x.test' })).toThrow('PUBLIC_URL must be an http or https URL');
  });
});

describe('the submissions folder', () => {
  it('is off unless it is named, and only the dev stack names it', () => {
    expect(loadConfig({}).submissionsDir).toBeUndefined();
    expect(loadConfig({ MAPS_SUBMISSIONS_DIR: ' ./box ' }).submissionsDir).toBe(path.resolve('./box'));
    const compose = (name: string) => fs.readFileSync(path.resolve(__dirname, '../../../deploy', name), 'utf8');
    expect(compose('docker-compose.yml')).not.toMatch(/MAPS_SUBMISSIONS|\/submissions/);
    expect(compose('docker-compose.shattered-archive-experimental.yml')).toContain('MAPS_SUBMISSIONS_DIR: "/submissions"');
  });
});
