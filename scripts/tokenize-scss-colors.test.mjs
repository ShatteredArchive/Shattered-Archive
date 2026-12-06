// node --test scripts/tokenize-scss-colors.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  classFromVariable,
  colourLiterals,
  loadTokens,
  neutralToken,
  normalizeHex,
  parseRgbArgs,
  propClass,
  scanDeclarations,
  tokenizeText,
  tokenizeValue,
} from './tokenize-scss-colors.mjs';

const tokens = loadTokens();
const run = (text) => tokenizeText(text, tokens);

describe('scanDeclarations', () => {
  it('finds declarations, skips selectors, comments and strings', () => {
    const text = `/* color: #fff; */\n.a:hover { color: #ccc; // background: #000\n  content: "x;y"; }\n.b { border: 1px solid #333 }`;
    const props = scanDeclarations(text).map((d) => d.prop);
    assert.deepEqual(props, ['color', 'content', 'border']);
  });

  it('does not take a selector with a pseudo class for a declaration', () => {
    assert.deepEqual(scanDeclarations('a:hover { color: red; }').map((d) => d.prop), ['color']);
  });
});

describe('propClass and roles', () => {
  it('names the kind of surface a property paints', () => {
    assert.equal(propClass('background-color'), 'bg');
    assert.equal(propClass('color'), 'text');
    assert.equal(propClass('border-bottom'), 'border');
    assert.equal(propClass('box-shadow'), 'shadow');
    assert.equal(propClass('$bg'), 'var');
    assert.equal(propClass('stroke'), 'other');
  });

  it('reads a SCSS variable name for its role', () => {
    assert.equal(classFromVariable('bg-raised'), 'bg');
    assert.equal(classFromVariable('border'), 'border');
    assert.equal(classFromVariable('text-dim'), 'text');
    assert.equal(classFromVariable('accent'), 'saturated');
    assert.equal(classFromVariable('warn'), null);
  });

  it('puts neutral greys in the buckets of themeTokens.json', () => {
    assert.equal(neutralToken('bg', [16, 16, 16]), 'bg');
    assert.equal(neutralToken('bg', [24, 24, 24]), 'surface1');
    assert.equal(neutralToken('bg', [42, 42, 42]), 'surface2');
    assert.equal(neutralToken('bg', [51, 51, 51]), 'surface3');
    assert.equal(neutralToken('bg', [204, 204, 204]), 'strong');
    assert.equal(neutralToken('text', [224, 224, 224]), 'text');
    assert.equal(neutralToken('text', [154, 154, 154]), 'textMuted');
    assert.equal(neutralToken('text', [85, 85, 85]), 'textDim');
    assert.equal(neutralToken('text', [17, 17, 17]), 'textInverse');
    assert.equal(neutralToken('border', [34, 34, 34]), 'borderSubtle');
    assert.equal(neutralToken('border', [51, 51, 51]), 'border');
    assert.equal(neutralToken('border', [85, 85, 85]), 'borderStrong');
    assert.equal(neutralToken('bg', [0, 0, 0]), null);
  });

  it('every token the script can emit is in themeTokens.json', () => {
    const names = new Set(tokens.ui.map((t) => t.name));
    for (const t of ['bg', 'surface1', 'surface2', 'surface3', 'strong', 'text', 'textMuted', 'textDim', 'textInverse', 'borderSubtle', 'border', 'borderStrong', 'accent', 'shade-rgb', 'tint-rgb', 'accent-rgb', 'scheme']) {
      assert.ok(names.has(t), t);
    }
  });
});

describe('tokenizeText', () => {
  it('keeps the original literal as the fallback', () => {
    const r = run('.a { background: #181818; color: #ccc; border: 1px solid #333; }');
    assert.equal(
      r.text,
      '.a { background: var(--sa-ui-surface1, #181818); color: var(--sa-ui-text, #ccc); border: 1px solid var(--sa-ui-border, #333); }',
    );
    assert.equal(r.changes.length, 3);
  });

  it('handles a gradient, nested colours and !important', () => {
    const r = run('.a { background: linear-gradient(to bottom, #222, #111); color: #CCC !important; }');
    assert.equal(
      r.text,
      '.a { background: linear-gradient(to bottom, var(--sa-ui-surface2, #222), var(--sa-ui-bg, #111)); color: var(--sa-ui-text, #CCC) !important; }',
    );
  });

  it('turns black and white rgba into rgb triplet tokens in a multi-shadow value', () => {
    const r = run('.a { box-shadow: 0 0 6px rgba(0, 0, 0, 0.5), 0 1px 0 rgba(255,255,255,.1); background: rgb(0 0 0 / 60%); }');
    assert.equal(
      r.text,
      '.a { box-shadow: 0 0 6px rgb(var(--sa-ui-shade-rgb, 0 0 0) / 0.5), 0 1px 0 rgb(var(--sa-ui-tint-rgb, 255 255 255) / .1); background: rgb(var(--sa-ui-shade-rgb, 0 0 0) / 60%); }',
    );
  });

  it('maps the accent green and its rgba, and leaves an unknown saturated colour listed', () => {
    const r = run('.a { color: #8bc34a; background: rgba(139, 195, 74, 0.3); border-color: #ff5252; }');
    assert.equal(
      r.text,
      '.a { color: var(--sa-ui-accent, #8bc34a); background: rgb(var(--sa-ui-accent-rgb, 139 195 74) / 0.3); border-color: #ff5252; }',
    );
    assert.deepEqual(r.left.map((l) => l.literal), ['#ff5252']);
    assert.match(r.left[0].reason, /saturated/);
  });

  it('leaves pure black, alpha hex and 3 or 4 digit forms it cannot place, and takes 3 digit hex it can', () => {
    const r = run('.a { background: #000; color: #FFF; border-color: #ffffff80; outline-color: #0008; }');
    assert.equal(r.text, '.a { background: #000; color: var(--sa-ui-text, #FFF); border-color: #ffffff80; outline-color: #0008; }');
    assert.equal(r.left.length, 3);
  });

  it('does not touch comments, strings, url(), interpolation or selectors', () => {
    const src = [
      '/* color: #fff; */',
      '#abc .x { content: "#fff"; }',
      '.b { background: url("data:image/svg+xml;utf8,<svg fill=\'%23fff\' stroke=\'#ccc\'/>") #181818; margin: #{$gap}; }',
      '// background: #181818;',
    ].join('\n');
    const r = run(src);
    assert.equal(
      r.text,
      src.replace('#181818; margin', 'var(--sa-ui-surface1, #181818); margin').replace(/^(\.b[^\n]*)$/m, (l) => l),
    );
    assert.equal(r.changes.length, 1);
  });

  it('is idempotent: a second run changes nothing', () => {
    const once = run('.a { background: #181818; color: #ccc; box-shadow: 0 0 4px rgba(0,0,0,.5); color-scheme: dark; }').text;
    const twice = run(once);
    assert.equal(twice.text, once);
    assert.equal(twice.changes.length, 0);
    assert.deepEqual(twice.left, [], 'an already-tokenised value is not reported as left alone');
  });

  it('handles color-scheme, scrollbar-color and nested rules', () => {
    const r = run('.a { color-scheme: dark; scrollbar-color: #555 #111; &:hover { background: #1f1f1f; } }');
    assert.equal(
      r.text,
      '.a { color-scheme: var(--sa-ui-scheme, dark); scrollbar-color: var(--sa-ui-borderStrong, #555) var(--sa-ui-bg, #111); &:hover { background: var(--sa-ui-surface2, #1f1f1f); } }',
    );
  });

  it('reads SCSS variable declarations by name and lists the ones it cannot place', () => {
    const r = run('$bg: #181818;\n$border: #333;\n$warn: #e0b341;\n$gap: 8px;\n');
    assert.equal(r.text, '$bg: var(--sa-ui-surface1, #181818);\n$border: var(--sa-ui-border, #333);\n$warn: #e0b341;\n$gap: 8px;\n');
    assert.deepEqual(r.left.map((l) => l.literal), ['#e0b341']);
  });

  it('works on a value that spans several lines', () => {
    const r = run('.a {\n  box-shadow:\n    0 0 4px rgba(0, 0, 0, 0.4),\n    inset 0 1px 0 #333;\n}\n');
    assert.equal(
      r.text,
      '.a {\n  box-shadow:\n    0 0 4px rgb(var(--sa-ui-shade-rgb, 0 0 0) / 0.4),\n    inset 0 1px 0 #333;\n}\n',
    );
    assert.deepEqual(r.left.map((l) => l.prop), ['box-shadow']);
  });
});

describe('theme-keep marker', () => {
  it('leaves a declaration with the marker on its line alone, lists it with the reason, and still rewrites its neighbours', () => {
    const src = '$surface: #17191d; // theme-keep: equals the renderer halo\n.a { background: #17191d; /* theme-keep: the picture */ }\n.b { background: #17191d; }\n';
    const r = run(src);
    assert.ok(r.text.startsWith('$surface: #17191d; // theme-keep'), 'the pinned variable is untouched');
    assert.match(r.text, /\.a \{ background: #17191d; \/\* theme-keep: the picture \*\/ \}/, 'the pinned line is untouched in full');
    assert.match(r.text, /\.b \{ background: var\(--sa-ui-/, 'an unpinned declaration still follows a token');
    assert.deepEqual(
      r.left.filter((l) => l.reason === 'pinned by a theme-keep comment').map((l) => `${l.prop} ${l.literal}`),
      ['$surface #17191d', 'background #17191d'],
    );
  });
});

describe('helpers', () => {
  it('parseRgbArgs reads comma and space forms and refuses variables', () => {
    assert.deepEqual(parseRgbArgs('0, 0, 0, 0.5'), { r: 0, g: 0, b: 0, a: '0.5' });
    assert.deepEqual(parseRgbArgs('255 255 255 / 10%'), { r: 255, g: 255, b: 255, a: '10%' });
    assert.equal(parseRgbArgs('$r, 0, 0, 0.5'), null);
    assert.equal(parseRgbArgs('var(--x), 0, 0'), null);
  });

  it('normalizeHex and colourLiterals', () => {
    assert.equal(normalizeHex('#ABC'), '#aabbcc');
    assert.deepEqual(colourLiterals('1px solid #333, var(--a, #fff) rgba(0,0,0,.5)'), ['#333', 'rgba(0,0,0,.5)']);
  });

  it('tokenizeValue returns the value unchanged for a property with no colour role and lists the literal', () => {
    const r = tokenizeValue('fill', '#ccc', tokens);
    assert.equal(r.value, '#ccc');
    assert.equal(r.left[0].literal, '#ccc');
  });
});

describe('command line', () => {
  const script = fileURLToPath(new URL('./tokenize-scss-colors.mjs', import.meta.url));
  const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tokenize-'));

  it('--write rewrites a file, keeps CRLF line endings, and a second --write changes nothing', () => {
    const dir = folder();
    const file = path.join(dir, 'a.module.scss');
    fs.writeFileSync(file, '.a {\r\n  color: #ccc;\r\n}\r\n');
    const first = spawnSync(process.execPath, [script, '--write', file], { encoding: 'utf8' });
    assert.equal(first.status, 0, first.stderr);
    const after = fs.readFileSync(file, 'utf8');
    assert.equal(after, '.a {\r\n  color: var(--sa-ui-text, #ccc);\r\n}\r\n');
    spawnSync(process.execPath, [script, '--write', file], { encoding: 'utf8' });
    assert.equal(fs.readFileSync(file, 'utf8'), after);
  });

  it('--dry-run writes nothing and a missing mode or file list is a usage error', () => {
    const dir = folder();
    const file = path.join(dir, 'b.module.scss');
    fs.writeFileSync(file, '.a { color: #ccc; }\n');
    const dry = spawnSync(process.execPath, [script, '--dry-run', file], { encoding: 'utf8' });
    assert.equal(dry.status, 0);
    assert.match(dry.stdout, /1 tokenised/);
    assert.equal(fs.readFileSync(file, 'utf8'), '.a { color: #ccc; }\n');
    assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
    assert.equal(spawnSync(process.execPath, [script, '--write'], { encoding: 'utf8' }).status, 2);
  });
});
