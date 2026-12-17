#!/usr/bin/env node
/**
 * Moves the colours of a phone-app (shatteredarchive-mobile, dsl-client) file onto the theme, the same way tokenize-scss-colors.mjs does for the web
 * client: every colour keeps its OLD literal as the fallback, so under the Default theme the file is exactly what it was.
 *
 *   node scripts/tokenize-mobile-styles.mjs --report | --dry-run | --write | --verify [--root <dsl-client>] [--base <git ref>] <files relative to root...>
 *
 * What a file gets
 *  - `const styles = StyleSheet.create({...})` at module level becomes `const useStyles = makeStyles((t) => ({...}))` (only when it holds a colour);
 *    each colour property in it becomes `t.c('<token>', '<old literal>')` (or `t.a('shade'|'tint', <alpha>, '<old literal>')` for black/white with alpha);
 *  - every component that reads the sheet gets `const styles = useStyles();` as its first statement;
 *  - colours written inline in a component (JSX colour attributes such as `color=`, inline `{ color: '#fff' }` style objects) become
 *    `{theme.c('<token>', '<old literal>')}` with `const theme = useAppTheme();`;
 *  - the imports are added, and `StyleSheet` is dropped from the react-native import when nothing else uses it.
 * What it never decides: a colour whose role is not clear (a saturated colour that is not in SATURATED, a colour held in a constant or an
 * identifier, a class component, a module-level object) is LEFT and listed, so a person decides it. Pure black and `transparent` are left on purpose.
 *
 * --verify proves the Default-equality rule (plan phase 16.2): the style objects of the converted file, with every t.c/t.a call replaced by its
 * fallback, equal the style objects of the same file at --base (default HEAD), key by key.
 *
 * Work item 2026-12-04_four-new-themes-level-9-and-more (amendment A23).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { isNeutral, neutralToken, normalizeHex, parseHex, parseRgbArgs } from './tokenize-scss-colors.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.join(here, '..', '..', 'shatteredarchive-mobile', 'dsl-client');

/** The kind of surface a style property or JSX attribute paints. */
export const STYLE_PROPS = {
  color: 'text',
  tintColor: 'text',
  textDecorationColor: 'text',
  backgroundColor: 'bg',
  borderColor: 'border',
  borderTopColor: 'border',
  borderBottomColor: 'border',
  borderLeftColor: 'border',
  borderRightColor: 'border',
  borderStartColor: 'border',
  borderEndColor: 'border',
};
export const JSX_PROPS = {
  color: 'text',
  tintColor: 'text',
  placeholderTextColor: 'text',
  selectionColor: 'accent',
  thumbColor: 'bg',
  underlayColor: 'bg',
};
/** `trackColor={{ false: '#444', true: '#0e639c' }}`: the two states of a Switch. */
const OBJECT_JSX_PROPS = { trackColor: 'bg' };

/**
 * Saturated colours of the phone app that have a role. A colour not listed here is left for a person: a tile's identity colour, a syntax colour of
 * the code editor and the like are data, not theme. A string is the token for every kind of surface; an object gives a token per kind (`bg`) and a `default`.
 */
export const SATURATED = {
  '#007acc': 'accent',
  '#0e639c': 'accent',
  '#1177bb': 'accent',
  '#0078d4': 'accent',
  '#9cdcfe': 'accent',
  '#8ab4f8': 'accent',
  '#4a6fa5': 'accent',
  '#2f4f7f': 'accent',
  '#e0a050': 'warn',
  '#094771': { bg: 'surface3', default: 'accent' },
  '#f44747': 'danger',
  '#e05555': 'danger',
  '#ff5252': 'danger',
  '#ff6b6b': 'danger',
  '#f48771': 'danger',
  '#e74c3c': 'danger',
  '#6a9955': 'ok',
  '#89d185': 'ok',
  '#f1c40f': 'warn',
  '#e5c07b': 'warn',
  '#cca700': 'warn',
  '#ffcc00': 'warn',
  // the Autopilot colour set (components/autoleveling/ui.tsx COLORS): its accent and warn
  '#4ec9b0': 'accent',
  '#ce9178': 'warn',
  // an accent-tinted fill and its border (a selected chip, a status card), a danger press tint: translucent over whatever surface they sit on
  '#12332d': { a: ['accent', 0.2] },
  '#1f5a4e': { a: ['accent', 0.4] },
  '#3a1f1f': { a: ['shade', 0.12] },
  // cool-grey secondary text
  '#99aaaa': 'textMuted',
  '#99bbdd': 'textMuted',
  // the world map's blue-grey chrome (its buttons, panels and lists): one role per kind of surface
  '#8a94a0': { text: 'textMuted', border: 'border', default: 'border' },
  '#4a5764': { border: 'border', bg: 'surface3', default: 'border' },
  '#2b333d': { bg: 'surface3', border: 'border', default: 'surface3' },
  '#4a6191': 'accent',
  '#cfd6de': { text: 'text', border: 'borderStrong', default: 'text' },
  '#c4ccd4': { text: 'text', border: 'borderStrong', default: 'text' },
  '#e9ecef': { text: 'text', border: 'borderStrong', default: 'text' },
  '#9aa4ad': 'textMuted',
  '#f0c36d': 'warn',
  '#ffd54a': 'warn',
  '#ff4488': 'danger',
  // book editor, organisations, auth callback, themed text: a tag chip and a disabled button fill, bluish secondary greys, the default link blue
  '#1e2a36': 'surface3',
  '#334155': 'surface3',
  '#7a7a8a': 'textMuted',
  '#a0a0b0': 'textMuted',
  '#0a7ea4': 'accent',
};
const FILLS = new Set(['accent', 'danger', 'ok', 'warn']);

function satToken(hex, cls) {
  const entry = SATURATED[hex];
  if (!entry) return null;
  if (typeof entry === 'string') return entry;
  if (entry.a) return entry;
  return entry[cls] ?? entry.default;
}

/**
 * What to do with one colour literal.
 * Returns { call: 'c', token } | { call: 'a', token, alpha } | { skip: true } (not a colour to theme) | { left: reason }.
 */
export function classifyLiteral(text, cls, sibling = {}) {
  const raw = text.trim();
  if (raw === 'transparent') return { skip: true };
  let rgb = null;
  let hex = null;
  if (/^#/.test(raw)) {
    // black or white with an alpha written as eight hex digits (a modal backdrop, #000000aa): the shade or tint token at that alpha
    const withAlpha = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(raw);
    if (withAlpha && /^(000000|ffffff)$/i.test(withAlpha[1])) {
      return { call: 'a', token: withAlpha[1] === '000000' ? 'shade' : 'tint', alpha: Number((parseInt(withAlpha[2], 16) / 255).toFixed(2)) };
    }
    rgb = parseHex(raw);
    if (!rgb) return { left: 'hex with an alpha channel' };
    hex = normalizeHex(raw);
  } else if (raw === 'white') {
    rgb = [255, 255, 255];
    hex = '#ffffff';
  } else if (/^rgba?\(/i.test(raw)) {
    const args = parseRgbArgs(raw.slice(raw.indexOf('(') + 1, raw.lastIndexOf(')')));
    if (!args) return { left: 'rgba with an unusual form' };
    const alpha = Number(args.a);
    if (args.r === 0 && args.g === 0 && args.b === 0) return { call: 'a', token: 'shade', alpha };
    if (args.r === 255 && args.g === 255 && args.b === 255) return { call: 'a', token: 'tint', alpha };
    return { left: 'rgba colour with no token' };
  } else {
    return { left: 'not a hex or rgba colour' };
  }
  // black text on a coloured fill is the text OF that fill (a primary button), so it follows the theme's inverse text
  if (hex === '#000000' && cls === 'text' && FILLS.has(sibling.fill)) return { call: 'c', token: 'textInverse' };
  if (hex === '#000000') return { left: 'pure black is left alone (terminal fill and shade colour)' };
  const sat = satToken(hex, cls);
  if (sat && typeof sat === 'object') return { call: 'a', token: sat.a[0], alpha: sat.a[1] };
  // a role of plain text still turns to the inverse text when it sits on a coloured fill
  if (sat === 'text' && cls === 'text' && FILLS.has(sibling.fill)) return { call: 'c', token: 'textInverse' };
  if (sat) return { call: 'c', token: sat };
  if (!isNeutral(rgb) || cls === 'accent') return { left: 'saturated colour with no role in SATURATED' };
  const token = neutralToken(cls, rgb);
  if (!token) return { left: `no neutral role for class ${cls}` };
  // light text on a coloured fill is the text OF that fill, not the page text
  if (cls === 'text' && token === 'text' && FILLS.has(sibling.fill)) return { call: 'c', token: 'textInverse' };
  // the phone is dark-only: a very dark grey used as text is a dim label on a dark page, not dark text on a light fill
  if (cls === 'text' && token === 'textInverse') return { call: 'c', token: 'textDim' };
  return { call: 'c', token };
}

const isStringLike = (n) => n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n));
/** The colour a known constant (`COLORS.text`, listed in tokenize-mobile-styles.constants.json) stands for, else null. */
function constantValue(n) {
  if (!n || !ts.isPropertyAccessExpression(n)) return null;
  const table = constants();
  const key = n.getText();
  return key !== '_comment' && Object.hasOwn(table, key) ? table[key] : null;
}
const hookName = (name) => `use${name[0].toUpperCase()}${name.slice(1)}`;
const looksLikeComponent = (name) => /^[A-Z]/.test(name ?? '') || /^use[A-Z]/.test(name ?? '');

function parse(text, fileName) {
  return ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, /\.tsx$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** `makeStyles((t) => ({...}))`: { param: 't', body: the object literal } or null. */
function madeSheet(n) {
  if (!ts.isCallExpression(n) || n.expression.getText() !== 'makeStyles') return null;
  const fn = n.arguments[0];
  if (!fn || !ts.isArrowFunction(fn) || !fn.parameters[0] || !ts.isIdentifier(fn.parameters[0].name)) return null;
  let body = fn.body;
  while (ts.isParenthesizedExpression(body)) body = body.expression;
  return ts.isObjectLiteralExpression(body) ? { param: fn.parameters[0].name.text, body } : null;
}

function isStyleSheetCreate(n) {
  return (
    ts.isCallExpression(n) &&
    ts.isPropertyAccessExpression(n.expression) &&
    n.expression.expression.getText() === 'StyleSheet' &&
    n.expression.name.text === 'create' &&
    n.arguments.length === 1 &&
    ts.isObjectLiteralExpression(n.arguments[0])
  );
}

/** The module-level statement that holds `node`, or null. */
function topStatement(node) {
  let n = node;
  while (n.parent && !ts.isSourceFile(n.parent)) n = n.parent;
  return n.parent ? n : null;
}

/** For a module-level statement: where a hook call can go, or why not. */
function hostOf(stmt) {
  const name = (n) => n?.name?.text;
  if (ts.isFunctionDeclaration(stmt)) {
    const isDefault = stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    if (!looksLikeComponent(name(stmt)) && !(isDefault && !name(stmt))) return { manual: `function ${name(stmt) ?? '(anonymous)'} is not a component` };
    return stmt.body ? { block: stmt.body } : { manual: 'function without a body' };
  }
  if (ts.isVariableStatement(stmt)) {
    const decl = stmt.declarationList.declarations[0];
    if (!decl || !ts.isIdentifier(decl.name)) return { manual: 'destructured declaration' };
    let init = decl.initializer;
    while (init && ts.isCallExpression(init)) init = init.arguments.find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a)) ?? init.arguments[0];
    if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
      if (!looksLikeComponent(decl.name.text)) return { manual: `${decl.name.text} is not a component` };
      if (ts.isBlock(init.body)) return { block: init.body };
      return { manual: `${decl.name.text} has an expression body` };
    }
    return { manual: `module-level constant ${decl.name.text}` };
  }
  if (ts.isClassDeclaration(stmt)) return { manual: `class ${name(stmt) ?? ''} (hooks need a function component)` };
  return { manual: 'module-level code' };
}

/**
 * Tokenises one file's text. Returns { text, changes: [{literal, token, where}], left: [{literal, reason, line}], manual: [{reason, line}], sheets }.
 */
export function tokenizeText(text, fileName = 'file.tsx') {
  const sf = parse(text, fileName);
  const edits = [];
  const changes = [];
  const left = [];
  const manual = [];
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
  const themeVar = /\btheme\b/.test(text) ? 'appTheme' : 'theme';
  const warnings = [];
  // The background literal that a text colour sits on: in the same style object, or in the one it is named for (`sendBtnText` sits on `sendBtn`).
  const ownBg = (obj) => {
    const prop = obj.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText() === 'backgroundColor');
    if (!prop) return null;
    if (isStringLike(prop.initializer)) return prop.initializer.text;
    if (constantValue(prop.initializer)) return constantValue(prop.initializer);
    if (ts.isCallExpression(prop.initializer) && /\.c$/.test(prop.initializer.expression.getText())) {
      const fb = prop.initializer.arguments[1];
      if (isStringLike(fb)) return fb.text;
      if (fb && constantValue(fb)) return constantValue(fb);
    }
    return null;
  };
  const fillOf = (obj) => {
    const own = ownBg(obj);
    if (own) return own;
    const keyProp = obj.parent;
    if (!keyProp || !ts.isPropertyAssignment(keyProp) || !keyProp.parent || !ts.isObjectLiteralExpression(keyProp.parent)) return null;
    const key = keyProp.name.getText().replace(/['"]/g, '');
    if (!/(Text|Label)/.test(key)) {
      // `textSelected` sits on `chipSelected`: a state suffix pairs a colour-only style with the style of the same state that has the fill
      const state = /(Selected|Active|On|Checked|Current)$/.exec(key)?.[1];
      if (!state) return null;
      const peer = keyProp.parent.properties.find(
        (p) => p !== keyProp && ts.isPropertyAssignment(p) && p.name.getText().replace(/['"]/g, '').endsWith(state) && ts.isObjectLiteralExpression(p.initializer) && ownBg(p.initializer),
      );
      return peer ? ownBg(peer.initializer) : null;
    }
    const base = key.replace(/(Text|Label)/, '');
    const pair = keyProp.parent.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText().replace(/['"]/g, '') === base && ts.isObjectLiteralExpression(p.initializer));
    return pair ? ownBg(pair.initializer) : null;
  };
  const fixedFill = (obj) => {
    const lit = fillOf(obj);
    return lit !== null && Boolean(classifyLiteral(lit, 'bg').left);
  };
  const fillIsThemed = (obj) => {
    const lit = fillOf(obj);
    return lit !== null && Boolean(classifyLiteral(lit, 'bg').call);
  };
  const isThemeCall = (n) => ts.isCallExpression(n) && /^(t|theme|appTheme)\.(c|a|hud|terminal)$/.test(n.expression.getText());

  // 1. module-level StyleSheet.create sheets
  const sheets = new Map(); // name -> { decl, call, arg, hook, colours: number }
  for (const stmt of sf.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.initializer && isStyleSheetCreate(decl.initializer)) {
        sheets.set(decl.name.text, { decl, call: decl.initializer, arg: decl.initializer.arguments[0], hook: hookName(decl.name.text), colours: 0 });
      } else if (ts.isIdentifier(decl.name) && decl.initializer) {
        // a sheet that is already a makeStyles factory (a file part-converted by hand or by an earlier run): its remaining colours are themed in place
        const made = madeSheet(decl.initializer);
        if (made) sheets.set(decl.name.text, { decl, call: decl.initializer, arg: made.body, param: made.param, existing: true, colours: 0 });
      }
    }
  }
  const sheetOf = (n) => {
    for (const s of sheets.values()) if (n.getStart() >= s.arg.getStart() && n.getEnd() <= s.arg.getEnd()) return s;
    return null;
  };
  const hostsNeeding = new Map(); // statement -> { theme: bool, sheets: Set<name> }
  const need = (stmt) => {
    if (!hostsNeeding.has(stmt)) hostsNeeding.set(stmt, { theme: false, sheets: new Set() });
    return hostsNeeding.get(stmt);
  };

  // What a colour literal becomes, given what it sits on.
  const decide = (value, cls, ownerObject) => {
    let sibling = {};
    if (ownerObject) {
      const fill = fillOf(ownerObject);
      if (fill) {
        const r = classifyLiteral(fill, 'bg');
        if (r.call === 'c' && FILLS.has(r.token)) sibling = { fill: r.token };
      }
    }
    let result = classifyLiteral(value, cls, sibling);
    // text over a fill that stays as it is must stay as it is too (a themed text colour on a fixed dark fill turns unreadable on a light theme)
    if (result.call && cls === 'text' && ownerObject && fixedFill(ownerObject)) result = { left: 'text over a fill that is left as it is' };
    return result;
  };

  // 2. colour properties anywhere
  const handleLiteral = (litNode, cls, ownerObject, anchor, valueOverride) => {
    const value = valueOverride ?? litNode.text ?? litNode.getText();
    const result = decide(value, cls, ownerObject);
    if (result.skip) return;
    if (result.left && cls === 'text' && ownerObject && fillIsThemed(ownerObject) && /saturated/.test(result.left)) {
      warnings.push({ line: lineOf(litNode), reason: litNode.getText() + ' is a fixed text colour over a themed fill: check the contrast' });
    }
    if (result.left) {
      left.push({ literal: litNode.getText(), reason: result.left, line: lineOf(litNode) });
      return;
    }
    const sheet = sheetOf(litNode);
    let callee;
    if (sheet) {
      callee = sheet.param ?? 't';
      sheet.colours += 1;
    } else {
      const stmt = topStatement(litNode);
      const host = stmt ? hostOf(stmt) : { manual: 'outside any statement' };
      if (host.manual) {
        manual.push({ reason: `${litNode.getText()}: ${host.manual}`, line: lineOf(litNode) });
        return;
      }
      callee = themeVar;
      need(stmt).theme = true;
    }
    const inJsxAttr = anchor === 'jsx-attr';
    const lit = inJsxAttr ? `'${value}'` : litNode.getText();
    const call = result.call === 'c' ? `${callee}.c('${result.token}', ${lit})` : `${callee}.a('${result.token}', ${result.alpha}, ${lit})`;
    edits.push({ start: litNode.getStart(), end: litNode.getEnd(), text: inJsxAttr ? `{${call}}` : call });
    changes.push({ literal: lit, token: result.token, where: sheet ? 'sheet' : 'inline', line: lineOf(litNode) });
  };

  const handleValue = (valueNode, cls, ownerObject, anchor) => {
    if (isStringLike(valueNode)) return handleLiteral(valueNode, cls, ownerObject, anchor);
    if (ts.isConditionalExpression(valueNode)) {
      handleValue(valueNode.whenTrue, cls, ownerObject, 'expr');
      handleValue(valueNode.whenFalse, cls, ownerObject, 'expr');
      return;
    }
    if (ts.isParenthesizedExpression(valueNode)) return handleValue(valueNode.expression, cls, ownerObject, 'expr');
    if (isThemeCall(valueNode)) {
      // Already themed. A text colour is re-decided, so that a file converted before a pairing rule existed is brought in line: text that sits on a
      // coloured fill becomes textInverse, text on a fill that is left alone goes back to its literal. Nothing else is ever rewritten.
      const [tokenArg, fallbackArg] = valueNode.arguments;
      if (valueNode.expression.getText().endsWith('.c') && cls === 'text' && valueNode.arguments.length === 2 && isStringLike(tokenArg) && isStringLike(fallbackArg)) {
        const result = decide(fallbackArg.text, cls, ownerObject);
        if (result.left && !/saturated|pure black|alpha/.test(result.left)) {
          edits.push({ start: valueNode.getStart(), end: valueNode.getEnd(), text: fallbackArg.getText() });
          left.push({ literal: fallbackArg.getText(), reason: result.left, line: lineOf(valueNode) });
          const sheet = sheetOf(valueNode);
          if (sheet) sheet.colours += 1;
        } else if (result.call === 'c' && ((result.token === 'textInverse' && tokenArg.text === 'text') || (result.token === 'textDim' && tokenArg.text === 'textInverse'))) {
          edits.push({ start: tokenArg.getStart(), end: tokenArg.getEnd(), text: `'${result.token}'` });
          changes.push({ literal: fallbackArg.getText(), token: result.token, where: 'retoken', line: lineOf(valueNode) });
          const sheet = sheetOf(valueNode);
          if (sheet) sheet.colours += 1;
        }
      }
      return;
    }
    if (ts.isBinaryExpression(valueNode) && (valueNode.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken || valueNode.operatorToken.kind === ts.SyntaxKind.BarBarToken)) {
      handleValue(valueNode.left, cls, ownerObject, 'expr');
      handleValue(valueNode.right, cls, ownerObject, 'expr');
      return;
    }
    if (ts.isIdentifier(valueNode) && valueNode.text === 'undefined') return;
    if (constantValue(valueNode)) return handleLiteral(valueNode, cls, ownerObject, anchor, constantValue(valueNode));
    manual.push({ reason: `${valueNode.getText().slice(0, 60)}: a colour held in an expression`, line: lineOf(valueNode) });
  };

  const visit = (n) => {
    if (ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name))) {
      const key = n.name.text;
      if (Object.hasOwn(STYLE_PROPS, key) && !(ts.isObjectLiteralExpression(n.initializer))) handleValue(n.initializer, STYLE_PROPS[key], n.parent, 'prop');
    }
    if (ts.isJsxAttribute(n) && ts.isIdentifier(n.name) && n.initializer) {
      const key = n.name.text;
      if (Object.hasOwn(JSX_PROPS, key)) {
        if (isStringLike(n.initializer)) handleLiteral(n.initializer, JSX_PROPS[key], null, 'jsx-attr');
        else if (ts.isJsxExpression(n.initializer) && n.initializer.expression) handleValue(n.initializer.expression, JSX_PROPS[key], null, 'prop');
      } else if (Object.hasOwn(OBJECT_JSX_PROPS, key) && ts.isJsxExpression(n.initializer) && n.initializer.expression && ts.isObjectLiteralExpression(n.initializer.expression)) {
        for (const p of n.initializer.expression.properties) if (ts.isPropertyAssignment(p)) handleValue(p.initializer, OBJECT_JSX_PROPS[key], null, 'prop');
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);

  // 3. sheets: only those holding a colour are converted
  const converted = new Map();
  for (const [name, s] of sheets) {
    if (s.colours === 0 || s.existing) continue;
    converted.set(name, s);
    edits.push({ start: s.decl.name.getStart(), end: s.decl.name.getEnd(), text: s.hook });
    edits.push({ start: s.call.getStart(), end: s.arg.getStart(), text: 'makeStyles((t) => (' });
    edits.push({ start: s.arg.getEnd(), end: s.call.getEnd(), text: '))' });
  }

  // 4. every reader of a converted sheet gets the hook
  const readSheet = (n) => {
    if (ts.isIdentifier(n) && converted.has(n.text)) {
      const s = converted.get(n.text);
      const p = n.parent;
      const isDecl = p === s.decl && p.name === n;
      const isMember = ts.isPropertyAccessExpression(p) && p.name === n;
      const isKey = ts.isPropertyAssignment(p) && p.name === n;
      if (!isDecl && !isMember && !isKey) {
        const stmt = topStatement(n);
        const inOwnDecl = s.decl.getStart() <= n.getStart() && n.getEnd() <= s.decl.getEnd();
        if (!inOwnDecl && stmt) {
          const host = hostOf(stmt);
          if (host.manual) manual.push({ reason: `reads ${n.text}: ${host.manual}`, line: lineOf(n) });
          else need(stmt).sheets.add(n.text);
        } else if (!inOwnDecl) manual.push({ reason: `reads ${n.text} outside a statement`, line: lineOf(n) });
      }
    }
    ts.forEachChild(n, readSheet);
  };
  if (converted.size) readSheet(sf);

  for (const [stmt, what] of hostsNeeding) {
    const host = hostOf(stmt);
    if (host.manual) continue; // already listed
    const lines = [];
    if (what.theme) lines.push(`const ${themeVar} = useAppTheme();`);
    for (const name of what.sheets) lines.push(`const ${name} = ${converted.get(name).hook}();`);
    if (!lines.length) continue;
    const block = host.block;
    const first = block.statements[0];
    const NL = String.fromCharCode(10);
    const leading = (from) => /^[ \t]*/.exec(text.slice(from))[0];
    const braceLine = text.lastIndexOf(NL, block.getStart()) + 1;
    const firstLine = first ? text.lastIndexOf(NL, first.getStart()) + 1 : -1;
    const sameLine = Boolean(first) && firstLine === braceLine;
    const indent = first && !sameLine ? leading(firstLine) : `${leading(braceLine)}  `;
    const body = lines.map((l) => indent + l).join(NL);
    edits.push({ start: block.getStart() + 1, end: block.getStart() + 1, text: `${NL}${body}${sameLine ? NL + indent : ''}` });
  }

  // 5. imports
  const wantsMake = converted.size > 0;
  const wantsTheme = [...hostsNeeding.values()].some((h) => h.theme);
  const imports = sf.statements.filter(ts.isImportDeclaration);
  const addLines = [];
  if (wantsMake && !/from '@\/features\/theme\/make-styles'/.test(text)) addLines.push("import { makeStyles } from '@/features/theme/make-styles';");
  if (wantsTheme && !/from '@\/features\/theme\/use-app-theme'/.test(text)) addLines.push("import { useAppTheme } from '@/features/theme/use-app-theme';");
  if (addLines.length) {
    const lastImport = imports[imports.length - 1];
    if (lastImport) edits.push({ start: lastImport.getEnd(), end: lastImport.getEnd(), text: `\n${addLines.join('\n')}` });
    else edits.push({ start: 0, end: 0, text: `${addLines.join('\n')}\n` });
  }

  let out = text;
  for (const e of [...edits].sort((a, b) => b.start - a.start || b.end - a.end)) out = out.slice(0, e.start) + e.text + out.slice(e.end);

  // 6. drop an unused StyleSheet import
  if (converted.size) {
    if (!usesIdentifier(out, fileName, 'StyleSheet')) out = dropNamedImport(out, fileName, 'react-native', 'StyleSheet');
  }
  return { text: out, changes, left, manual, warnings, sheets: converted.size };
}

/** True when `name` is used as code (not in an import or a comment). */
function usesIdentifier(text, fileName, name) {
  let used = false;
  const visit = (n) => {
    if (ts.isImportDeclaration(n)) return;
    if (ts.isIdentifier(n) && n.text === name) used = true;
    ts.forEachChild(n, visit);
  };
  visit(parse(text, fileName));
  return used;
}

function dropNamedImport(text, fileName, from, name) {
  const sf = parse(text, fileName);
  for (const imp of sf.statements.filter(ts.isImportDeclaration)) {
    if (imp.moduleSpecifier.text !== from) continue;
    const named = imp.importClause?.namedBindings;
    if (!named || !ts.isNamedImports(named)) continue;
    const els = named.elements;
    const i = els.findIndex((e) => e.name.text === name);
    if (i < 0 || els.length < 2) continue;
    if (i < els.length - 1) return text.slice(0, els[i].getStart()) + text.slice(els[i + 1].getStart());
    return text.slice(0, els[i - 1].getEnd()) + text.slice(els[i].getEnd());
  }
  return text;
}

// ---------------------------------------------------------------------------------------------------------------------
// Default-equality: the style objects of a file with every theme call replaced by its fallback

let knownConstants = null;
/** Constants a sheet may name instead of a colour (tokenize-mobile-styles.constants.json), read as their literal. */
function constants() {
  knownConstants ??= JSON.parse(fs.readFileSync(path.join(here, 'tokenize-mobile-styles.constants.json'), 'utf8'));
  return knownConstants;
}

/** Evaluates a style expression into plain data; anything that is not data becomes { $expr: source }. */
function evalNode(n) {
  if (isStringLike(n)) return n.text;
  if (ts.isNumericLiteral(n)) return Number(n.text);
  if (n.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (n.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (n.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isParenthesizedExpression(n)) return evalNode(n.expression);
  if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(n.operand)) return -Number(n.operand.text);
  if (ts.isArrayLiteralExpression(n)) return n.elements.map(evalNode);
  if (ts.isObjectLiteralExpression(n)) {
    const out = [];
    for (const p of n.properties) {
      if (ts.isPropertyAssignment(p)) out.push([p.name.getText().replace(/^['"]|['"]$/g, ''), evalNode(p.initializer)]);
      else if (ts.isShorthandPropertyAssignment(p)) out.push([p.name.text, { $expr: p.name.text }]);
      else if (ts.isSpreadAssignment(p)) out.push(['...', { $expr: p.expression.getText() }]);
      else out.push(['?', { $expr: p.getText() }]);
    }
    return { $object: out };
  }
  if (ts.isCallExpression(n) && /^(t|theme|appTheme)\.(c|a|hud|terminal)$/.test(n.expression.getText())) return evalNode(n.arguments[n.arguments.length - 1]);
  if (ts.isConditionalExpression(n)) return { $cond: [n.condition.getText().replace(/\s+/g, ' '), evalNode(n.whenTrue), evalNode(n.whenFalse)] };
  const source = n.getText().replace(/\s+/g, ' ');
  return Object.hasOwn(constants(), source) ? constants()[source] : { $expr: source };
}

/** { name -> data } for every module-level StyleSheet.create / makeStyles sheet; `useStyles` and `styles` are the same name. */
export function extractSheets(text, fileName = 'file.tsx') {
  const sf = parse(text, fileName);
  const out = {};
  for (const stmt of sf.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
      const init = decl.initializer;
      let obj = null;
      if (isStyleSheetCreate(init)) obj = init.arguments[0];
      else if (ts.isCallExpression(init) && init.expression.getText() === 'makeStyles' && init.arguments[0] && ts.isArrowFunction(init.arguments[0])) {
        let body = init.arguments[0].body;
        while (ts.isParenthesizedExpression(body)) body = body.expression;
        if (ts.isObjectLiteralExpression(body)) obj = body;
        else if (ts.isCallExpression(body) && isStyleSheetCreate(body)) obj = body.arguments[0];
      }
      if (!obj) continue;
      const nm = decl.name.text.replace(/^use([A-Z])/, (_, c) => c.toLowerCase());
      out[nm] = evalNode(obj);
    }
  }
  return out;
}

/** Differences between the sheets of two texts, as readable lines; empty when equal. */
export function compareSheets(baseText, newText, fileName = 'file.tsx') {
  const a = extractSheets(baseText, fileName);
  const b = extractSheets(newText, fileName);
  const problems = [];
  const walk = (x, y, where) => {
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (x && y && typeof x === 'object' && typeof y === 'object' && '$object' in x && '$object' in y) {
      const kx = x.$object.map(([k]) => k);
      const ky = y.$object.map(([k]) => k);
      if (JSON.stringify(kx) !== JSON.stringify(ky)) problems.push(`${where}: keys differ (${kx.join(',')}) vs (${ky.join(',')})`);
      for (const [k, v] of x.$object) {
        const other = y.$object.find(([kk]) => kk === k);
        if (other) walk(v, other[1], `${where}.${k}`);
      }
      return;
    }
    problems.push(`${where}: ${JSON.stringify(x)} became ${JSON.stringify(y)}`);
  };
  for (const name of Object.keys(a)) {
    if (!(name in b)) problems.push(`sheet ${name} is gone`);
    else walk(a[name], b[name], name);
  }
  for (const name of Object.keys(b)) if (!(name in a)) problems.push(`sheet ${name} is new`);
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------------

function readBase(root, rel, ref) {
  return execFileSync('git', ['show', `${ref}:./${rel}`], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).replace(/\r\n/g, '\n');
}

function main(argv) {
  const args = argv.filter((a) => a !== '--');
  const mode = args.find((a) => ['--report', '--dry-run', '--write', '--verify'].includes(a));
  if (!mode) {
    console.error('usage: tokenize-mobile-styles.mjs --report | --dry-run | --write | --verify [--root <dsl-client>] [--base <ref>] <files...>');
    return 2;
  }
  const valueOf = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : null;
  };
  const root = path.resolve(valueOf('--root') ?? DEFAULT_ROOT);
  const base = valueOf('--base') ?? 'HEAD';
  const files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--root' && args[i - 1] !== '--base');
  if (!files.length) {
    console.error(`${mode} needs the files to look at (relative to ${root})`);
    return 2;
  }
  let bad = 0;
  const leftBy = {};
  const totals = { changed: 0, left: 0, manual: 0 };
  for (const rel of files) {
    const abs = path.join(root, rel);
    const original = fs.readFileSync(abs, 'utf8');
    const crlf = original.includes('\r\n');
    const text = original.replace(/\r\n/g, '\n');
    if (mode === '--verify') {
      const problems = compareSheets(readBase(root, rel, base), text, rel);
      console.log(`${rel}: ${problems.length ? `${problems.length} DIFFERENCE(S)` : 'equal to the base under Default'}`);
      for (const p of problems) console.log(`  ${p}`);
      bad += problems.length;
      continue;
    }
    const result = tokenizeText(text, rel);
    totals.changed += result.changes.length;
    totals.left += result.left.length;
    totals.manual += result.manual.length;
    console.log(`${rel}: ${result.changes.length} themed (${result.sheets} sheet(s)), ${result.left.length} left, ${result.manual.length} for a person`);
    for (const l of result.left) {
      const key = `${l.literal}  [${l.reason}]`;
      leftBy[key] = (leftBy[key] ?? 0) + 1;
    }
    for (const m of result.manual) console.log(`  MANUAL line ${m.line}: ${m.reason}`);
    for (const w of result.warnings) console.log(`  CHECK line ${w.line}: ${w.reason}`);
    if (mode === '--report') for (const l of result.left) console.log(`  left line ${l.line}: ${l.literal} (${l.reason})`);
    if (mode === '--write' && result.text !== text) fs.writeFileSync(abs, crlf ? result.text.replace(/\n/g, '\r\n') : result.text, 'utf8');
  }
  if (mode === '--verify') {
    console.log(bad ? `\n${bad} difference(s)` : '\nall equal');
    return bad ? 1 : 0;
  }
  console.log(`\nTotal: ${totals.changed} themed, ${totals.left} left, ${totals.manual} for a person, ${files.length} files`);
  const rows = Object.entries(leftBy).sort((a, b) => b[1] - a[1]);
  if (rows.length) {
    console.log('\nLeft alone (count, literal, reason):');
    for (const [k, v] of rows.slice(0, 60)) console.log(`  ${v}  ${k}`);
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
