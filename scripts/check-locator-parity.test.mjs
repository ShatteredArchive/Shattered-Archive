// node --test scripts/check-locator-parity.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { GROUPS, SOURCE, compare, copyOf, header } from './check-locator-parity.mjs';

const locate = GROUPS.find((group) => group.name === 'locate');
const route = GROUPS.find((group) => group.name === 'route');
const everyFile = GROUPS.flatMap((group) => group.files.map((name) => `${group.name}/${name}`));

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'locator-parity-'));
const target = (mobile, group, name) => path.join(mobile, group.target, name);

describe('copyOf', () => {
  it('points the schema import at the phone’s own and says where the file came from', () => {
    const copy = copyOf(locate, 'locator.ts', "import { DIRECTIONS } from '../schema.js';\r\nexport const a = 1;\r\n");
    assert.equal(copy, `${header(locate, 'locator.ts')}import { DIRECTIONS } from './schema';\nexport const a = 1;\n`);
  });
  it('points an import of another copied file at the copy', () => {
    const copy = copyOf(locate, 'locator.ts', "import { exitMask } from './fingerprint.js';\n");
    assert.equal(copy, `${header(locate, 'locator.ts')}import { exitMask } from './fingerprint';\n`);
  });
  it('copies the cases whole', () => {
    assert.equal(copyOf(locate, 'cases.json', '{"a":1}\r\n'), '{"a":1}\n');
  });
  it('refuses an import the phone cannot resolve', () => {
    assert.throws(() => copyOf(locate, 'locator.ts', "import { x } from './replay.js';\n"), /cannot resolve/);
  });
  it('points the route group’s schema import at the locator’s schema file, one folder tree away', () => {
    const copy = copyOf(route, 'graph.ts', "import type { Direction } from '../schema.js';\n");
    assert.equal(copy, `${header(route, 'graph.ts')}import type { Direction } from '../../locate/schema';\n`);
  });
  it('rewrites a multi-line import of a sibling and refuses a multi-line import of anything else', () => {
    const multi = "import type {\n  RouteEdge,\n  RouteGraph,\n} from './graph.js';\n";
    assert.equal(copyOf(route, 'findRoute.ts', multi), `${header(route, 'findRoute.ts')}${multi.replace('./graph.js', './graph')}`);
    assert.throws(
      () => copyOf(route, 'findRoute.ts', "import type {\n  A,\n} from './locator.js';\n"),
      /findRoute\.ts: an import the phone copy cannot resolve/,
    );
  });
  it('refuses a locator sibling inside the route group and a route sibling inside the locate group', () => {
    assert.throws(() => copyOf(route, 'steps.ts', "import { locate } from './locator.js';\n"), /cannot resolve/);
    assert.throws(() => copyOf(locate, 'locator.ts', "import { findRoute } from './findRoute.js';\n"), /cannot resolve/);
  });
});

describe('compare', () => {
  it('names what is missing or changed in every group, writes it only when asked, and ignores line endings', () => {
    const mobile = folder();
    assert.deepEqual(compare(SOURCE, mobile), everyFile);
    assert.equal(fs.existsSync(target(mobile, locate, 'locator.ts')), false);
    assert.deepEqual(compare(SOURCE, mobile, true), everyFile);
    assert.equal(fs.existsSync(target(mobile, route, 'findRoute.ts')), true);
    assert.deepEqual(compare(SOURCE, mobile), []);
    const file = target(mobile, locate, 'roomText.ts');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\n/g, '\r\n'));
    assert.deepEqual(compare(SOURCE, mobile), []);
    fs.writeFileSync(file, `${fs.readFileSync(file, 'utf8')}// edited on the phone\n`);
    assert.deepEqual(compare(SOURCE, mobile), ['locate/roomText.ts']);
    const routeFile = target(mobile, route, 'steps.ts');
    fs.writeFileSync(routeFile, `${fs.readFileSync(routeFile, 'utf8')}// edited on the phone\n`);
    assert.deepEqual(compare(SOURCE, mobile), ['locate/roomText.ts', 'route/steps.ts']);
    assert.deepEqual(compare(SOURCE, mobile, true), ['locate/roomText.ts', 'route/steps.ts']);
    assert.deepEqual(compare(SOURCE, mobile), []);
    fs.rmSync(mobile, { recursive: true, force: true });
  });
  it('copies the route files with their imports resolved inside the phone’s tree', () => {
    const mobile = folder();
    compare(SOURCE, mobile, true);
    const graph = fs.readFileSync(target(mobile, route, 'graph.ts'), 'utf8');
    assert.match(graph, /from '\.\.\/\.\.\/locate\/schema';/);
    const search = fs.readFileSync(target(mobile, route, 'findRoute.ts'), 'utf8');
    assert.match(search, /from '\.\/graph';/);
    assert.doesNotMatch(search, /\.js'/);
    fs.rmSync(mobile, { recursive: true, force: true });
  });
});
