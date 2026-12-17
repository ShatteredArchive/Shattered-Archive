#!/usr/bin/env node
/**
 * Rewrites the colours of game-client stylesheets into theme tokens, keeping the original literal as the fallback:
 *
 *   background: #181818;   ->   background: var(--sa-ui-surface2, #181818);
 *   rgba(0, 0, 0, 0.6)     ->   rgb(var(--sa-ui-shade-rgb, 0 0 0) / 0.6)
 *
 * so a stylesheet looks exactly as before until a theme sets the token (docs/standards/scss.md, edge case TH-07).
 *
 *   node scripts/tokenize-scss-colors.mjs --report [files or folders...]     counts per file and what is left alone
 *   node scripts/tokenize-scss-colors.mjs --dry-run <files...>               prints the changed lines, writes nothing
 *   node scripts/tokenize-scss-colors.mjs --write <files...>                 rewrites the files
 *
 * Idempotent: a value that is already a var(...) is not touched. A colour it cannot place with confidence is left as it is and listed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const TOKENS_FILE = path.join(here, '..', 'apps', 'game-client', 'src', 'features', 'hudLayout', 'themeTokens.json');
export const STYLES_DIR = path.join(here, '..', 'apps', 'game-client', 'src', 'styles');

export function loadTokens(file = TOKENS_FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// ---------------------------------------------------------------------------------------------------------------------
// Scanning

/** Index of the parenthesis that closes the one opened at `open`, skipping strings; -1 when it never closes. */
export function matchParen(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i = skipString(text, i);
      continue;
    }
    if (c === '(') depth += 1;
    else if (c === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function skipString(text, start) {
  const quote = text[start];
  for (let i = start + 1; i < text.length; i += 1) {
    if (text[i] === '\\') i += 1;
    else if (text[i] === quote) return i;
  }
  return text.length - 1;
}

/**
 * The declarations of a stylesheet: { prop, valueStart, valueEnd } with offsets into `text`, so the value can be replaced in place.
 * Comments, strings and url(...) are skipped; a statement that ends in `{` is a selector or at-rule, not a declaration.
 */
export function scanDeclarations(text) {
  const found = [];
  let stmtStart = 0;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    if (c === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      i = end === -1 ? n : end;
      continue;
    }
    if (c === '"' || c === "'") {
      i = skipString(text, i) + 1;
      continue;
    }
    if (c === '(') {
      const close = matchParen(text, i);
      i = close === -1 ? n : close + 1;
      continue;
    }
    if (c === '{' || c === '}' || c === ';') {
      if (c !== '{') pushDeclaration(text, stmtStart, i, found);
      stmtStart = i + 1;
    }
    i += 1;
  }
  return found;
}

function pushDeclaration(text, start, end, out) {
  const raw = text.slice(start, end);
  // Drop leading whitespace and comments in front of the property name.
  const head = /^(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)*/.exec(raw)[0].length;
  const stmt = raw.slice(head);
  const m = /^(\$?[A-Za-z_-][\w-]*)\s*:(?!:)/.exec(stmt);
  if (!m) return;
  const prop = m[1];
  const valueStart = start + head + m[0].length;
  out.push({ prop, valueStart, valueEnd: end });
}


// ---------------------------------------------------------------------------------------------------------------------
// Colours

/** [r,g,b] of a 3 or 6 digit hex, or null (4 and 8 digit hex carry alpha and are left alone). */
export function parseHex(hex) {
  const h = hex.slice(1);
  if (/^[0-9a-f]{3}$/i.test(h)) return [...h].map((d) => parseInt(d + d, 16));
  if (/^[0-9a-f]{6}$/i.test(h)) return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16));
  return null;
}

/** `#abc` / `#AABBCC` -> `#aabbcc`. */
export function normalizeHex(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return hex.toLowerCase();
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Splits the inside of rgb()/rgba(): { r, g, b, a } as strings, or null when it holds a variable or something odd. */
export function parseRgbArgs(inner) {
  if (/[$#]|var\(|\{/.test(inner)) return null;
  const parts = inner.trim().split(/\s*[,/]\s*|\s+/).filter(Boolean);
  if (parts.length !== 3 && parts.length !== 4) return null;
  const [r, g, b, a] = parts;
  if (![r, g, b].every((v) => /^\d+$/.test(v))) return null;
  if (a !== undefined && !/^(\d*\.?\d+%?)$/.test(a)) return null;
  return { r: Number(r), g: Number(g), b: Number(b), a: a ?? '1' };
}

const NEUTRAL_SPREAD = 12;

export function isNeutral([r, g, b]) {
  return Math.max(r, g, b) - Math.min(r, g, b) <= NEUTRAL_SPREAD;
}

/** Property -> the kind of surface the colour paints. */
export function propClass(prop) {
  const p = prop.toLowerCase();
  if (p.startsWith('$')) return 'var';
  if (p === 'color' || p === 'caret-color' || p === '-webkit-text-fill-color' || p === 'text-decoration-color') return 'text';
  if (p.startsWith('background')) return 'bg';
  if (p.startsWith('border') || p.startsWith('outline') || p === 'column-rule' || p === 'column-rule-color') return 'border';
  if (p === 'box-shadow' || p === 'text-shadow') return 'shadow';
  if (p === 'scrollbar-color') return 'scrollbar';
  if (p === 'color-scheme') return 'scheme';
  return 'other';
}

/** A SCSS variable's name hints at its role (`$bg-raised`, `$border`, `$text-dim`, `$accent`). */
export function classFromVariable(name) {
  const n = name.toLowerCase();
  if (/accent/.test(n)) return 'saturated';
  if (/border|line|divider/.test(n)) return 'border';
  if (/text|fg|color|muted|dim/.test(n)) return 'text';
  if (/bg|background|surface|panel|card|raised/.test(n)) return 'bg';
  return null;
}

/** Token for a neutral grey in a class, by its lightness (average of the channels). Null when it has no safe role. */
export function neutralToken(cls, rgb) {
  const v = Math.round((rgb[0] + rgb[1] + rgb[2]) / 3);
  if (v === 0) return null; // pure black is the terminal's fill and the shade colour, never a themed surface
  if (cls === 'bg') {
    if (v <= 20) return 'bg';
    if (v <= 30) return 'surface1';
    if (v <= 44) return 'surface2';
    if (v <= 90) return 'surface3';
    return 'strong';
  }
  if (cls === 'text') {
    if (v >= 184) return 'text';
    if (v >= 119) return 'textMuted';
    if (v > 64) return 'textDim';
    return 'textInverse';
  }
  if (cls === 'border') {
    if (v <= 42) return 'borderSubtle';
    if (v <= 79) return 'border';
    return 'borderStrong';
  }
  return null;
}

function tokenExpr(token, literal) {
  return `var(--sa-ui-${token}, ${literal})`;
}

/**
 * Rewrites the colours of one declaration value.
 * Returns { value, changes: [{ literal, token }], left: [{ literal, reason }] }.
 */
export function tokenizeValue(prop, value, tokens) {
  const cls0 = propClass(prop);
  const changes = [];
  const left = [];
  if (cls0 === 'scheme') {
    if (/var\(--sa-ui-scheme/.test(value)) return { value, changes, left };
    const m = /^\s*(dark|light)\s*(!important)?\s*$/.exec(value);
    if (!m) return { value, changes, left: [{ literal: value.trim(), reason: 'unrecognised color-scheme value' }] };
    const lead = /^\s*/.exec(value)[0];
    const tail = /\s*$/.exec(value)[0];
    changes.push({ literal: m[1], token: 'scheme' });
    return { value: `${lead}var(--sa-ui-scheme, ${m[1]})${m[2] ? ' !important' : ''}${tail}`, changes, left };
  }
  let cls = cls0;
  if (cls0 === 'var') cls = classFromVariable(prop.slice(1));
  if (cls === 'other' || cls === null) {
    // Still list the literals so a missed property is visible in the report.
    for (const lit of colourLiterals(value)) left.push({ literal: lit, reason: `property ${prop} has no colour role` });
    return { value, changes, left };
  }

  let out = '';
  let i = 0;
  let colourIndex = 0;
  while (i < value.length) {
    const c = value[i];
    if (c === '"' || c === "'") {
      const end = skipString(value, i);
      out += value.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    const rest = value.slice(i);
    let m = /^(var|url)\(/i.exec(rest);
    if (m && (i === 0 || !/[\w-]/.test(value[i - 1]))) {
      const close = matchParen(value, i + m[0].length - 1);
      const end = close === -1 ? value.length : close + 1;
      out += value.slice(i, end);
      i = end;
      continue;
    }
    m = /^(rgba?)\(/i.exec(rest);
    if (m && (i === 0 || !/[\w-]/.test(value[i - 1]))) {
      const open = i + m[0].length - 1;
      const close = matchParen(value, open);
      if (close === -1) {
        out += value.slice(i);
        break;
      }
      const literal = value.slice(i, close + 1);
      if (/var\(--sa-ui-/.test(literal)) {
        out += literal; // already a token
        colourIndex += 1;
        i = close + 1;
        continue;
      }
      const args = parseRgbArgs(value.slice(open + 1, close));
      const replacement = args ? rgbReplacement(args, tokens) : null;
      if (replacement) {
        out += replacement.text;
        changes.push({ literal, token: replacement.token });
      } else {
        out += literal;
        left.push({ literal, reason: args ? 'rgba colour with no token' : 'rgba with a variable or an unusual form' });
      }
      colourIndex += 1;
      i = close + 1;
      continue;
    }
    if (c === '#' && value[i + 1] !== '{') {
      const hm = /^#[0-9a-fA-F]+/.exec(rest);
      if (hm && !/[\w-]/.test(value[i + hm[0].length] ?? '')) {
        const literal = hm[0];
        const result = hexToken(literal, scrollbarOrClass(cls, colourIndex), tokens);
        if (result.token) {
          out += tokenExpr(result.token, literal);
          changes.push({ literal, token: result.token });
        } else {
          out += literal;
          left.push({ literal, reason: result.reason });
        }
        colourIndex += 1;
        i += literal.length;
        continue;
      }
    }
    out += c;
    i += 1;
  }
  return { value: out, changes, left };
}

function scrollbarOrClass(cls, index) {
  if (cls !== 'scrollbar') return cls;
  return index === 0 ? 'border' : 'bg';
}

function hexToken(literal, cls, tokens) {
  const rgb = parseHex(literal);
  if (!rgb) return { token: null, reason: 'hex with an alpha channel' };
  const key = normalizeHex(literal);
  if (key === '#000000') return { token: null, reason: 'pure black is left alone (terminal fill and shade colour)' };
  const saturated = tokens.saturated?.[key];
  if (saturated) return { token: saturated.token, reason: '' };
  if (!isNeutral(rgb) || cls === 'saturated') return { token: null, reason: 'saturated colour with no entry in themeTokens.json "saturated"' };
  const token = neutralToken(cls, rgb);
  if (!token) return { token: null, reason: `no neutral role for class ${cls}` };
  return { token, reason: '' };
}

function rgbReplacement(args, tokens) {
  const { r, g, b, a } = args;
  if (r === 0 && g === 0 && b === 0) return { token: 'shade-rgb', text: `rgb(var(--sa-ui-shade-rgb, 0 0 0) / ${a})` };
  if (r === 255 && g === 255 && b === 255) return { token: 'tint-rgb', text: `rgb(var(--sa-ui-tint-rgb, 255 255 255) / ${a})` };
  const accent = Object.values(tokens.saturated ?? {}).find((s) => s.token === 'accent');
  if (accent && accent.rgb === `${r} ${g} ${b}`) return { token: 'accent-rgb', text: `rgb(var(--sa-ui-accent-rgb, ${accent.rgb}) / ${a})` };
  return null;
}

/** Every hex or rgb()/rgba() literal of a value, outside var() and url(), in order. */
export function colourLiterals(value) {
  const out = [];
  let i = 0;
  while (i < value.length) {
    const c = value[i];
    if (c === '"' || c === "'") {
      i = skipString(value, i) + 1;
      continue;
    }
    const rest = value.slice(i);
    let m = /^(var|url)\(/i.exec(rest);
    if (m && (i === 0 || !/[\w-]/.test(value[i - 1]))) {
      const close = matchParen(value, i + m[0].length - 1);
      i = close === -1 ? value.length : close + 1;
      continue;
    }
    m = /^(rgba?)\(/i.exec(rest);
    if (m && (i === 0 || !/[\w-]/.test(value[i - 1]))) {
      const close = matchParen(value, i + m[0].length - 1);
      const end = close === -1 ? value.length : close + 1;
      out.push(value.slice(i, end));
      i = end;
      continue;
    }
    if (c === '#' && value[i + 1] !== '{') {
      const hm = /^#[0-9a-fA-F]+/.exec(rest);
      if (hm && !/[\w-]/.test(value[i + hm[0].length] ?? '')) {
        out.push(hm[0]);
        i += hm[0].length;
        continue;
      }
    }
    i += 1;
  }
  return out;
}

/** Tokenises a whole stylesheet. Returns { text, changes, left } where each entry names the property. */
export function tokenizeText(text, tokens) {
  const decls = scanDeclarations(text);
  let out = '';
  let cursor = 0;
  const changes = [];
  const left = [];
  for (const d of decls) {
    const value = text.slice(d.valueStart, d.valueEnd);
    // `theme-keep: <reason>` in a comment after the declaration (same line) pins it: the colour is part of a contract with code
    // (the world map's picture must equal the renderer's label halo) and must not follow a theme.
    const lineEnd = text.indexOf('\n', d.valueEnd);
    if (text.slice(d.valueEnd, lineEnd === -1 ? text.length : lineEnd).includes('theme-keep:')) {
      for (const literal of colourLiterals(value)) left.push({ prop: d.prop, literal, reason: 'pinned by a theme-keep comment' });
      continue;
    }
    const r = tokenizeValue(d.prop, value, tokens);
    for (const c of r.changes) changes.push({ prop: d.prop, ...c });
    for (const l of r.left) left.push({ prop: d.prop, ...l });
    if (r.value !== value) {
      out += text.slice(cursor, d.valueStart) + r.value;
      cursor = d.valueEnd;
    }
  }
  out += text.slice(cursor);
  return { text: out, changes, left };
}

// ---------------------------------------------------------------------------------------------------------------------
// Command line

function listStylesheets(inputs) {
  const roots = inputs.length ? inputs : [STYLES_DIR];
  const files = [];
  const walk = (p) => {
    const stat = fs.statSync(p);
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(p).sort()) walk(path.join(p, name));
    } else if (/\.scss$/.test(p) && !/\.theme\.scss$/.test(p)) {
      files.push(p);
    }
  };
  roots.forEach(walk);
  return files;
}

function main(argv) {
  const args = argv.filter((a) => a !== '--');
  const mode = args.find((a) => ['--report', '--dry-run', '--write'].includes(a));
  if (!mode) {
    console.error('usage: tokenize-scss-colors.mjs --report | --dry-run | --write [files or folders...]');
    return 2;
  }
  const inputs = args.filter((a) => !a.startsWith('--')).map((a) => path.resolve(a));
  if (mode !== '--report' && inputs.length === 0) {
    console.error(`${mode} needs the files to change`);
    return 2;
  }
  const tokens = loadTokens();
  const files = listStylesheets(inputs);
  const totals = { changed: 0, left: 0 };
  const byToken = {};
  const leftBy = {};
  for (const file of files) {
    const original = fs.readFileSync(file, 'utf8');
    const crlf = original.includes('\r\n');
    const result = tokenizeText(original.replace(/\r\n/g, '\n'), tokens);
    totals.changed += result.changes.length;
    totals.left += result.left.length;
    for (const c of result.changes) byToken[c.token] = (byToken[c.token] ?? 0) + 1;
    for (const l of result.left) {
      const key = `${l.literal}  [${l.reason}]`;
      leftBy[key] = (leftBy[key] ?? 0) + 1;
    }
    const rel = path.relative(path.join(here, '..'), file).replace(/\\/g, '/');
    console.log(`${rel}: ${result.changes.length} tokenised, ${result.left.length} left`);
    if (mode === '--dry-run' && result.text !== original.replace(/\r\n/g, '\n')) {
      const before = original.replace(/\r\n/g, '\n').split('\n');
      const after = result.text.split('\n');
      for (let k = 0; k < after.length; k += 1) if (before[k] !== after[k]) console.log(`  ${k + 1}: ${before[k]?.trim()}\n     -> ${after[k].trim()}`);
    }
    if (mode === '--write' && result.changes.length) {
      fs.writeFileSync(file, crlf ? result.text.replace(/\n/g, '\r\n') : result.text, 'utf8');
    }
  }
  console.log(`\nTotal: ${totals.changed} tokenised, ${totals.left} left, ${files.length} files`);
  console.log('By token:', JSON.stringify(byToken));
  const rows = Object.entries(leftBy).sort((a, b) => b[1] - a[1]);
  if (rows.length) {
    console.log('\nLeft alone (count, literal, reason):');
    for (const [k, v] of rows.slice(0, 80)) console.log(`  ${v}  ${k}`);
    if (rows.length > 80) console.log(`  ... and ${rows.length - 80} more kinds`);
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
