#!/usr/bin/env node
/**
 * Proves that tokenising a stylesheet did not change a colour (docs/standards/scss.md, edge case TH-07) and that token names stay in their
 * own layer (TH-06).
 *
 *   node scripts/verify-scss-tokens.mjs [--base-ref HEAD] [--base-dir <folder>] [files or folders...]
 *
 * For each file the colours are read in order after every var(--sa-ui-x, FALLBACK) is replaced by FALLBACK (and every
 * rgb(var(--sa-ui-x-rgb, R G B) / A) by rgba(R, G, B, A)), and compared with the same reading of the file at the base (git `HEAD` by default,
 * or the same file name under --base-dir). Because both sides are resolved, it still works after earlier phases were committed.
 * Also fails on a --sa-ui-* name that is not in themeTokens.json, and on a component stylesheet that SETS a --sa-ui-* variable (only a
 * theme skin under styles/hud/themes/ does).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { STYLES_DIR, colourLiterals, loadTokens, matchParen, normalizeHex, parseRgbArgs, scanDeclarations } from './tokenize-scss-colors.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');

/** Replaces every var(--sa-ui-*, X) with X, and the rgb triplet form with rgba(). */
export function resolveFallbacks(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i, i + 80);
    const triplet = /^rgb\(\s*var\(--sa-ui-[\w-]+-rgb\s*,/.exec(rest);
    if (triplet) {
      const open = i + 3;
      const close = matchParen(text, open);
      if (close !== -1) {
        const inner = text.slice(open + 1, close);
        const m = /^\s*var\(--sa-ui-[\w-]+-rgb\s*,\s*(\d+)\s+(\d+)\s+(\d+)\s*\)\s*\/\s*([\d.]+%?)\s*$/.exec(inner);
        if (m) {
          out += `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${m[4]})`;
          i = close + 1;
          continue;
        }
      }
    }
    // --sa-terminal-bg is the one HUD token a component stylesheet may read (the terminal fill follows the theme), always with its black fallback.
    if (/^var\(--sa-(ui-[\w-]+|terminal-bg)\s*,/.test(rest)) {
      const open = i + 3;
      const close = matchParen(text, open);
      if (close !== -1) {
        const inner = text.slice(open + 1, close);
        const comma = inner.indexOf(',');
        out += resolveFallbacks(inner.slice(comma + 1).trim());
        i = close + 1;
        continue;
      }
    }
    out += text[i];
    i += 1;
  }
  return out;
}

function canonicalColour(literal) {
  if (literal.startsWith('#')) return normalizeHex(literal);
  const m = /^rgba?\((.*)\)$/i.exec(literal.trim());
  const args = m ? parseRgbArgs(m[1]) : null;
  if (!args) return literal.trim().toLowerCase();
  const a = args.a.endsWith('%') ? String(Number(args.a.slice(0, -1)) / 100) : String(Number(args.a));
  return `rgba(${args.r},${args.g},${args.b},${a})`;
}

/** The colours of a stylesheet, in order, as `prop colour` strings, with every token resolved to its fallback. */
export function colourSequence(text) {
  // A line carrying `theme-added:` is a declaration the theme work added on purpose (for example a ::placeholder colour whose fallback equals the
  // browser default); it is not part of the sequence, which proves only that existing colours did not change.
  const kept = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => !line.includes('theme-added:'))
    .join('\n');
  const resolved = resolveFallbacks(kept);
  const out = [];
  for (const d of scanDeclarations(resolved)) {
    const value = resolved.slice(d.valueStart, d.valueEnd);
    if (d.prop === 'color-scheme') {
      out.push(`${d.prop} ${value.trim().toLowerCase()}`);
      continue;
    }
    for (const lit of colourLiterals(value)) out.push(`${d.prop} ${canonicalColour(lit)}`);
  }
  return out;
}

/** Differences between two readings: [{ index, expected, actual }]; a length difference is reported at the first missing index. */
export function compareSequences(base, current) {
  const diffs = [];
  const n = Math.max(base.length, current.length);
  for (let i = 0; i < n; i += 1) {
    if (base[i] !== current[i]) diffs.push({ index: i, expected: base[i] ?? '(missing)', actual: current[i] ?? '(missing)' });
  }
  return diffs;
}

/** Token names used as var(--sa-ui-NAME ...) that themeTokens.json does not declare. */
export function unknownTokens(text, tokens) {
  const known = new Set(tokens.ui.map((t) => t.name));
  const bad = new Set();
  for (const m of text.matchAll(/var\(--sa-ui-([\w-]+)/g)) if (!known.has(m[1])) bad.add(m[1]);
  return [...bad];
}

/** Custom properties a stylesheet SETS (`--name: value`), skipping comments. */
export function setCustomProperties(text) {
  const names = [];
  for (const d of scanDeclarations(text.replace(/\r\n/g, '\n'))) if (d.prop.startsWith('--')) names.push(d.prop);
  return names;
}

/**
 * TH-06: what a theme skin may set is the --sa-ui-<token> names of themeTokens.json and the hud names; nothing else.
 * Returns the offending names.
 */
export function skinNameProblems(skinText, tokens) {
  const ui = new Set(tokens.ui.map((t) => `--sa-ui-${t.name}`));
  const hud = new Set(tokens.hud);
  const ansi = new Set(tokens.ansi ?? []); // the darker game colours a light skin sets (themeAnsiLight.json)
  return setCustomProperties(skinText).filter((n) => !ui.has(n) && !hud.has(n) && !ansi.has(n));
}

/** A component stylesheet must read tokens, never set them. */
export function componentSetsToken(text) {
  return setCustomProperties(text).filter((n) => n.startsWith('--sa-ui-'));
}

function listFiles(inputs) {
  const files = [];
  const walk = (p) => {
    if (fs.statSync(p).isDirectory()) fs.readdirSync(p).sort().forEach((name) => walk(path.join(p, name)));
    else if (/\.scss$/.test(p)) files.push(p);
  };
  (inputs.length ? inputs : [STYLES_DIR]).forEach(walk);
  return files;
}

function baseText(file, { baseRef, baseDir }) {
  if (baseDir) {
    const p = path.join(baseDir, path.basename(file));
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  }
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const r = spawnSync('git', ['-C', ROOT, 'show', `${baseRef}:${rel}`], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
}

export function verifyFile(file, text, base, tokens) {
  const problems = [];
  const isSkin = /[\\/]themes[\\/][^\\/]+\.theme\.scss$/.test(file);
  for (const name of unknownTokens(text, tokens)) problems.push(`unknown token --sa-ui-${name}`);
  if (isSkin) {
    for (const name of skinNameProblems(text, tokens)) problems.push(`skin sets ${name}, which is neither a --sa-ui token nor a HUD name`);
    return problems;
  }
  for (const name of componentSetsToken(text)) problems.push(`stylesheet sets ${name}; only a theme skin sets tokens`);
  if (base !== null) {
    for (const d of compareSequences(colourSequence(base), colourSequence(text))) {
      problems.push(`colour ${d.index}: expected ${d.expected}, found ${d.actual}`);
    }
  }
  return problems;
}

function main(argv) {
  const args = argv.filter((a) => a !== '--');
  let baseRef = 'HEAD';
  let baseDir = null;
  const inputs = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--base-ref') baseRef = args[(i += 1)];
    else if (args[i] === '--base-dir') baseDir = path.resolve(args[(i += 1)]);
    else if (args[i].startsWith('--')) {
      console.error(`unknown argument: ${args[i]}`);
      return 2;
    } else inputs.push(path.resolve(args[i]));
  }
  const tokens = loadTokens();
  let bad = 0;
  let checked = 0;
  for (const file of listFiles(inputs)) {
    const text = fs.readFileSync(file, 'utf8');
    const base = baseText(file, { baseRef, baseDir });
    const problems = verifyFile(file, text, base, tokens);
    checked += 1;
    if (problems.length) {
      bad += 1;
      console.error(`${path.relative(ROOT, file).replace(/\\/g, '/')}:`);
      for (const p of problems.slice(0, 12)) console.error(`  ${p}`);
      if (problems.length > 12) console.error(`  ... and ${problems.length - 12} more`);
    }
  }
  if (bad) {
    console.error(`verify-scss-tokens: ${bad} of ${checked} files differ from their base`);
    return 1;
  }
  console.log(`verify-scss-tokens: OK (${checked} files, colours match the base)`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
