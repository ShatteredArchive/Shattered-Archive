// node --test scripts/verify-scss-tokens.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadTokens, tokenizeText } from './tokenize-scss-colors.mjs';
import {
  colourSequence,
  compareSequences,
  componentSetsToken,
  resolveFallbacks,
  skinNameProblems,
  unknownTokens,
  verifyFile,
} from './verify-scss-tokens.mjs';

const tokens = loadTokens();

describe('resolveFallbacks', () => {
  it('replaces a token with its fallback, including nested calls and the rgb triplet form', () => {
    assert.equal(resolveFallbacks('color: var(--sa-ui-text, #ccc);'), 'color: #ccc;');
    assert.equal(
      resolveFallbacks('background: linear-gradient(var(--sa-ui-bg, #111), var(--sa-ui-surface2, #222));'),
      'background: linear-gradient(#111, #222);',
    );
    assert.equal(resolveFallbacks('x: rgb(var(--sa-ui-shade-rgb, 0 0 0) / 0.6);'), 'x: rgba(0, 0, 0, 0.6);');
    assert.equal(resolveFallbacks('background: var(--sa-terminal-bg, #000);'), 'background: #000;');
  });

  it('leaves a var() that is not a --sa-ui token alone', () => {
    assert.equal(resolveFallbacks('a: var(--sa-panel-bg, #111);'), 'a: var(--sa-panel-bg, #111);');
  });
});

describe('colourSequence', () => {
  it('leaves out a declaration marked theme-added, and only that one', () => {
    const src = '.a { color: #ccc; }\n.a::placeholder { color: var(--sa-ui-textDim, #757575); /* theme-added: readable on light themes */ }\n.b { color: #111; }';
    assert.deepEqual(colourSequence(src), ['color #cccccc', 'color #111111']);
  });

  it('reads colours in order and ignores the spelling of the same colour', () => {
    const a = colourSequence('.a { color: #CCC; background: rgba(0,0,0,.5); }');
    const b = colourSequence('.a { color: var(--sa-ui-text, #cccccc); background: rgb(var(--sa-ui-shade-rgb, 0 0 0) / 0.5); }');
    assert.deepEqual(a, b);
  });

  it('is unchanged by tokenising a real-looking stylesheet (the property the script exists to prove)', () => {
    const src = [
      '.modal { background: #101010; border: 1px solid #333; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.85); color-scheme: dark; }',
      '.btn { background: linear-gradient(#222, #111); color: #FFF !important; &:hover { background: rgba(255,255,255,0.08); } }',
      '.list { scrollbar-color: #555 #111; border-bottom: 1px solid #ff5252; }',
    ].join('\n');
    const result = tokenizeText(src, tokens);
    assert.ok(result.changes.length > 8);
    assert.deepEqual(compareSequences(colourSequence(src), colourSequence(result.text)), []);
  });
});

describe('verifyFile', () => {
  const base = '.a { color: #ccc; background: #181818; }';

  it('passes when the fallback is the original literal', () => {
    const now = '.a { color: var(--sa-ui-text, #ccc); background: var(--sa-ui-surface1, #181818); }';
    assert.deepEqual(verifyFile('x/a.module.scss', now, base, tokens), []);
  });

  it('rejects a fallback that is not the original literal', () => {
    const now = '.a { color: var(--sa-ui-text, #cdcdcd); background: var(--sa-ui-surface1, #181818); }';
    const problems = verifyFile('x/a.module.scss', now, base, tokens);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /expected color #cccccc, found color #cdcdcd/);
  });

  it('rejects a colour that was added or removed', () => {
    const problems = verifyFile('x/a.module.scss', '.a { color: var(--sa-ui-text, #ccc); }', base, tokens);
    assert.match(problems.join('\n'), /\(missing\)/);
  });

  it('rejects an unknown token name', () => {
    const problems = verifyFile('x/a.module.scss', '.a { color: var(--sa-ui-texxt, #ccc); background: #181818; }', base, tokens);
    assert.ok(problems.includes('unknown token --sa-ui-texxt'));
  });

  it('rejects a component stylesheet that sets a token, and accepts a skin that does (TH-06)', () => {
    const sets = ':root { --sa-ui-text: #fff; }';
    assert.match(verifyFile('x/a.module.scss', sets, null, tokens).join(), /only a theme skin sets tokens/);
    assert.deepEqual(verifyFile('styles/hud/themes/x.theme.scss', ":root[data-hud-theme='x'] { --sa-ui-text: #fff; --sa-accent: #e0a94a; }", null, tokens), []);
  });

  it('rejects a skin that sets a name outside both layers', () => {
    const skin = ":root[data-hud-theme='x'] { --sa-ui-text: #fff; --sa-surprise: red; --sa-ui-nope: #000; }";
    assert.deepEqual(skinNameProblems(skin, tokens), ['--sa-surprise', '--sa-ui-nope']);
  });

  it('passes a new file that has no base (nothing to compare)', () => {
    assert.deepEqual(verifyFile('x/new.module.scss', '.a { color: var(--sa-ui-text, #ccc); }', null, tokens), []);
  });
});

describe('helpers', () => {
  it('unknownTokens and componentSetsToken', () => {
    assert.deepEqual(unknownTokens('a: var(--sa-ui-bg, #111) var(--sa-ui-zzz, #222);', tokens), ['zzz']);
    assert.deepEqual(componentSetsToken('.a { --sa-ui-bg: #000; --local: 1px; }'), ['--sa-ui-bg']);
  });

  it('the legacy HUD names never appear as ui tokens (TH-06)', () => {
    const ui = new Set(tokens.ui.map((t) => `--sa-ui-${t.name}`));
    for (const hud of tokens.hud) assert.ok(!ui.has(hud), hud);
    assert.ok(tokens.hud.includes('--sa-accent'));
  });
});

describe('command line', () => {
  const script = fileURLToPath(new URL('./verify-scss-tokens.mjs', import.meta.url));
  const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'verify-tokens-'));

  it('compares against --base-dir by file name and exits 1 on a difference', () => {
    const baseDir = folder();
    const dir = folder();
    fs.writeFileSync(path.join(baseDir, 'a.module.scss'), '.a { color: #ccc; }\n');
    const file = path.join(dir, 'a.module.scss');
    fs.writeFileSync(file, '.a { color: var(--sa-ui-text, #ccc); }\n');
    const ok = spawnSync(process.execPath, [script, '--base-dir', baseDir, file], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    fs.writeFileSync(file, '.a { color: var(--sa-ui-text, #ddd); }\n');
    const bad = spawnSync(process.execPath, [script, '--base-dir', baseDir, file], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /expected color #cccccc, found color #dddddd/);
  });

  it('an unknown argument is a usage error', () => {
    assert.equal(spawnSync(process.execPath, [script, '--nope'], { encoding: 'utf8' }).status, 2);
  });
});
