import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyLiteral, compareSheets, extractSheets, tokenizeText } from './tokenize-mobile-styles.mjs';

const run = (text) => tokenizeText(text, 'Screen.tsx');

const SIMPLE = `import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

export function Panel() {
  return <View style={styles.box}><Text style={styles.label}>hi</Text></View>;
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#252526', borderColor: '#333', padding: 8 },
  label: { color: '#d4d4d4', fontSize: 12 },
});
`;

test('a sheet becomes makeStyles with every colour keeping its old literal, and its component reads the hook', () => {
  const r = run(SIMPLE);
  assert.match(r.text, /const useStyles = makeStyles\(\(t\) => \(\{/);
  assert.match(r.text, /backgroundColor: t\.c\('surface2', '#252526'\)/);
  assert.match(r.text, /borderColor: t\.c\('border', '#333'\)/);
  assert.match(r.text, /color: t\.c\('text', '#d4d4d4'\)/);
  assert.match(r.text, /export function Panel\(\) \{\n {2}const styles = useStyles\(\);\n {2}return/);
  assert.match(r.text, /import \{ makeStyles \} from '@\/features\/theme\/make-styles';/);
  assert.doesNotMatch(r.text, /StyleSheet/); // the now unused import is dropped
  assert.match(r.text, /import \{ Text, View \} from 'react-native';/);
  assert.equal(r.changes.length, 3);
  assert.equal(r.manual.length, 0);
});

test('under Default the converted sheet equals the original, key by key', () => {
  assert.deepEqual(compareSheets(SIMPLE, run(SIMPLE).text), []);
});

test('the check notices a colour, a number or a key that changed', () => {
  const converted = run(SIMPLE).text;
  assert.match(compareSheets(SIMPLE, converted.replace("'#252526')", "'#252527')"))[0], /backgroundColor/);
  assert.match(compareSheets(SIMPLE, converted.replace('padding: 8', 'padding: 9'))[0], /padding/);
  assert.match(compareSheets(SIMPLE, converted.replace('label:', 'caption:')).join('\n'), /label|caption/);
});

test('running it again changes nothing', () => {
  const once = run(SIMPLE).text;
  const twice = run(once);
  assert.equal(twice.text, once);
  assert.equal(twice.changes.length, 0);
});

test('StyleSheet stays imported when something else of it is still used', () => {
  const r = run(SIMPLE.replace('padding: 8 }', 'padding: 8, margin: StyleSheet.hairlineWidth }'));
  assert.match(r.text, /import \{ StyleSheet, Text, View \} from 'react-native';/);
});

test('saturated colours take their role, unknown ones are left and listed', () => {
  const r = run(`const styles = StyleSheet.create({
  a: { color: '#9cdcfe' },
  b: { color: '#f44747', borderColor: '#007acc' },
  c: { color: '#c586c0' },
  d: { backgroundColor: '#094771' },
});
export function X() { return <View style={styles.a} />; }
`);
  assert.match(r.text, /color: t\.c\('accent', '#9cdcfe'\)/);
  assert.match(r.text, /color: t\.c\('danger', '#f44747'\)/);
  assert.match(r.text, /borderColor: t\.c\('accent', '#007acc'\)/);
  assert.match(r.text, /backgroundColor: t\.c\('surface3', '#094771'\)/);
  assert.match(r.text, /color: '#c586c0'/);
  assert.deepEqual(r.left.map((l) => l.literal), ["'#c586c0'"]);
});

test('light text on a coloured fill is textInverse, on a plain surface it is text', () => {
  const r = run(`const styles = StyleSheet.create({
  button: { backgroundColor: '#0e639c', color: '#fff' },
  card: { backgroundColor: '#252526', color: '#fff' },
});
export function X() { return <View style={styles.button} />; }
`);
  assert.match(r.text, /backgroundColor: t\.c\('accent', '#0e639c'\),\s*color: t\.c\('textInverse', '#fff'\)/);
  assert.match(r.text, /backgroundColor: t\.c\('surface2', '#252526'\),\s*color: t\.c\('text', '#fff'\)/);
});

test('black and white with an alpha use the shade and tint tokens; pure black and transparent are left', () => {
  const r = run(`const styles = StyleSheet.create({
  a: { backgroundColor: 'rgba(0,0,0,0.55)' },
  b: { backgroundColor: 'rgba(255, 255, 255, 0.15)' },
  c: { backgroundColor: '#000' },
  d: { backgroundColor: 'transparent' },
});
export function X() { return <View style={styles.a} />; }
`);
  assert.match(r.text, /t\.a\('shade', 0\.55, 'rgba\(0,0,0,0\.55\)'\)/);
  assert.match(r.text, /t\.a\('tint', 0\.15, 'rgba\(255, 255, 255, 0\.15\)'\)/);
  assert.match(r.text, /c: \{ backgroundColor: '#000' \}/);
  assert.match(r.text, /d: \{ backgroundColor: 'transparent' \}/);
  assert.equal(r.left.length, 1);
});

test('a conditional colour is themed in both branches', () => {
  const r = run(`const styles = StyleSheet.create({ a: { color: ok ? '#6a9955' : '#f44747' } });
export function X() { return <View style={styles.a} />; }
`);
  assert.match(r.text, /color: ok \? t\.c\('ok', '#6a9955'\) : t\.c\('danger', '#f44747'\)/);
});

test('inline colours in a component use the theme: JSX attributes and style objects', () => {
  const r = run(`import { StyleSheet } from 'react-native';
export function Row() {
  return <View><Icon color="#9cdcfe" /><Text style={{ color: '#888' }} /><Switch trackColor={{ false: '#444', true: '#0e639c' }} /></View>;
}
`);
  assert.match(r.text, /const theme = useAppTheme\(\);/);
  assert.match(r.text, /color=\{theme\.c\('accent', '#9cdcfe'\)\}/);
  assert.match(r.text, /color: theme\.c\('textMuted', '#888'\)/);
  assert.match(r.text, /false: theme\.c\('surface3', '#444'\)/);
  assert.match(r.text, /true: theme\.c\('accent', '#0e639c'\)/);
  assert.match(r.text, /import \{ useAppTheme \} from '@\/features\/theme\/use-app-theme';/);
});

test('a name that is already `theme` makes the hook variable appTheme', () => {
  const r = run(`export function Row({ theme }) { return <Icon color="#9cdcfe" name={theme} />; }`);
  assert.match(r.text, /const appTheme = useAppTheme\(\);/);
  assert.match(r.text, /color=\{appTheme\.c\('accent', '#9cdcfe'\)\}/);
});

test('arrow and memo components are hosts; a helper function and a class are listed for a person', () => {
  const r = run(`const styles = StyleSheet.create({ a: { color: '#d4d4d4' } });
export const Row = React.memo((props) => { return <Text style={styles.a} />; });
const Item = () => { return <Text style={styles.a} />; };
function renderRow() { return <Text style={styles.a} />; }
class Old extends React.Component { render() { return <Text style={styles.a} />; } }
const Quick = () => <Text style={styles.a} />;
`);
  assert.match(r.text, /export const Row = React\.memo\(\(props\) => \{\n {2}const styles = useStyles\(\);/);
  assert.match(r.text, /const Item = \(\) => \{\n {2}const styles = useStyles\(\);/);
  const reasons = r.manual.map((m) => m.reason).join('\n');
  assert.match(reasons, /renderRow is not a component/);
  assert.match(reasons, /class Old/);
  assert.match(reasons, /Quick has an expression body/);
});

test('a colour held in an identifier or a module constant is listed, not guessed', () => {
  const r = run(`const GREEN = '#6a9955';
const styles = StyleSheet.create({ a: { color: GREEN } });
export function X() { return <View style={styles.a} />; }
`);
  assert.equal(r.changes.length, 0);
  assert.match(r.manual[0].reason, /GREEN/);
});

test('an inline colour outside a component is listed for a person', () => {
  const r = run(`export const OPTIONS = { headerStyle: { backgroundColor: '#252526' } };`);
  assert.equal(r.changes.length, 0);
  assert.match(r.manual[0].reason, /module-level constant OPTIONS/);
});

test('a file with no colour in its sheet is left exactly as it is', () => {
  const text = `import { StyleSheet } from 'react-native';
export function X() { return <View style={styles.a} />; }
const styles = StyleSheet.create({ a: { padding: 4 } });
`;
  const r = run(text);
  assert.equal(r.text, text);
});

test('a second sheet gets its own hook and name', () => {
  const r = run(`const styles = StyleSheet.create({ a: { color: '#d4d4d4' } });
const modalStyles = StyleSheet.create({ b: { backgroundColor: '#252526' } });
export function X() { return <View style={[styles.a, modalStyles.b]} />; }
`);
  assert.match(r.text, /const useModalStyles = makeStyles/);
  assert.match(r.text, /const styles = useStyles\(\);\n {2}const modalStyles = useModalStyles\(\);/);
  assert.deepEqual(Object.keys(extractSheets(r.text)).sort(), ['modalStyles', 'styles']);
});

test('classifyLiteral: lightness decides a neutral, the kind of surface decides the token', () => {
  assert.deepEqual(classifyLiteral('#121212', 'bg'), { call: 'c', token: 'bg' });
  assert.deepEqual(classifyLiteral('#444', 'border'), { call: 'c', token: 'border' });
  assert.deepEqual(classifyLiteral('#888', 'text'), { call: 'c', token: 'textMuted' });
  assert.ok(classifyLiteral('#c586c0', 'text').left);
  assert.ok(classifyLiteral('red', 'text').left);
  assert.deepEqual(classifyLiteral('transparent', 'bg'), { skip: true });
});

test('text over a fill that is left alone is left alone too, and the pair is not split', () => {
  const r = run(`const styles = StyleSheet.create({
  panel: { backgroundColor: 'rgba(24,24,24,0.82)', color: '#d4d4d4' },
  terminal: { backgroundColor: '#000', color: '#ccc' },
  plain: { color: '#d4d4d4' },
});
export function X() { return <View style={styles.panel} />; }
`);
  assert.match(r.text, /panel: \{ backgroundColor: 'rgba\(24,24,24,0\.82\)', color: '#d4d4d4' \}/);
  assert.match(r.text, /terminal: \{ backgroundColor: '#000', color: '#ccc' \}/);
  assert.match(r.text, /plain: \{ color: t\.c\('text', '#d4d4d4'\) \}/);
});

test('a fixed saturated text colour over a themed fill is reported for a contrast check', () => {
  const r = run(`const styles = StyleSheet.create({ bar: { backgroundColor: '#252526', color: '#c586c0' } });
export function X() { return <View style={styles.bar} />; }
`);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0].reason, /contrast/);
});

test('a sheet that named a known constant and now writes its colour compares equal; a different colour does not', () => {
  const before = `const styles = StyleSheet.create({ a: { color: COLORS.text } });`;
  assert.deepEqual(compareSheets(before, `const useStyles = makeStyles((t) => ({ a: { color: t.c('text', '#e6e6e6') } }));`), []);
  assert.match(compareSheets(before, `const useStyles = makeStyles((t) => ({ a: { color: t.c('text', '#e6e6e7') } }));`)[0], /a\.color/);
});

test('a text style named for a button (sendBtnText) is text on that button, so it is textInverse on a coloured one', () => {
  const r = run(`const styles = StyleSheet.create({
  sendBtn: { backgroundColor: '#007ACC' },
  sendBtnText: { color: '#fff', fontWeight: '600' },
  chip: { backgroundColor: '#2a2a2a' },
  chipText: { color: '#d4d4d4' },
  darkBtn: { backgroundColor: 'rgba(24,24,24,0.82)' },
  darkBtnText: { color: '#d4d4d4' },
});
export function X() { return <View style={styles.sendBtn} />; }
`);
  assert.match(r.text, /sendBtnText: \{ color: t\.c\('textInverse', '#fff'\)/);
  assert.match(r.text, /chipText: \{ color: t\.c\('text', '#d4d4d4'\) \}/);
  assert.match(r.text, /darkBtnText: \{ color: '#d4d4d4' \}/);
});

test('a file converted before the pairing rules is brought in line when it is run again, and nothing else is rewritten', () => {
  const older = `const useStyles = makeStyles((t) => ({
  sendBtn: { backgroundColor: t.c('accent', '#007ACC') },
  sendBtnText: { color: t.c('text', '#fff') },
  darkBtn: { backgroundColor: 'rgba(24,24,24,0.82)' },
  darkBtnText: { color: t.c('text', '#d4d4d4') },
  keep: { color: t.c('textMuted', '#888'), backgroundColor: t.c('surface2', '#252526') },
}));
export function X() { const styles = useStyles(); return <View style={styles.sendBtn} />; }
`;
  const r = run(older);
  assert.match(r.text, /sendBtnText: \{ color: t\.c\('textInverse', '#fff'\) \}/);
  assert.match(r.text, /darkBtnText: \{ color: '#d4d4d4' \}/);
  assert.match(r.text, /keep: \{ color: t\.c\('textMuted', '#888'\)/);
  assert.equal(run(r.text).text, r.text);
});

test('a very dark grey used as a colour on a dark-only app is a dim label (textDim), and an older textInverse for it is corrected', () => {
  assert.deepEqual(classifyLiteral('#3e3e42', 'text'), { call: 'c', token: 'textDim' });
  const r = run(`export function Row() { const theme = useAppTheme(); return <Icon color={theme.c('textInverse', '#3E3E42')} />; }`);
  assert.equal(r.text.includes("theme.c('textDim', '#3E3E42')"), true);
});

test('a comment that mentions StyleSheet does not keep an unused import alive', () => {
  const r = run(`import { StyleSheet, Text } from 'react-native';
// this screen keeps its own StyleSheet rather than sharing one
export function X() { return <Text style={styles.a} />; }
const styles = StyleSheet.create({ a: { color: '#d4d4d4' } });
`);
  assert.match(r.text, /import \{ Text \} from 'react-native';/);
});

test('a known constant (COLORS.text) is themed by its value and keeps its own name as the fallback; an unknown member is still listed', () => {
  const r = run(`const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.card, borderColor: COLORS.border },
  label: { color: COLORS.dim },
  title: { color: COLORS.text },
  other: { color: PALETTE.x },
});
export function X() { return <View style={styles.card} />; }
`);
  assert.match(r.text, /backgroundColor: t\.c\('surface\d', COLORS\.card\)/);
  assert.match(r.text, /borderColor: t\.c\('border', COLORS\.border\)/);
  assert.match(r.text, /label: \{ color: t\.c\('textMuted', COLORS\.dim\) \}/);
  assert.match(r.text, /title: \{ color: t\.c\('text', COLORS\.text\) \}/);
  assert.match(r.text, /other: \{ color: PALETTE\.x \}/);
  assert.equal(r.manual.length, 1);
  assert.match(r.manual[0].reason, /PALETTE\.x/);
  // under Default the converted sheet still equals the original
  const before = `const styles = StyleSheet.create({ a: { color: COLORS.dim } });`;
  assert.deepEqual(compareSheets(before, `const useStyles = makeStyles((t) => ({ a: { color: t.c('textMuted', COLORS.dim) } }));`), []);
});

test('light or black text on a constant accent fill is textInverse; black text on a plain surface is left alone', () => {
  const r = run(`const styles = StyleSheet.create({
  primary: { backgroundColor: COLORS.accent },
  primaryText: { color: '#000' },
  danger: { backgroundColor: COLORS.danger },
  dangerText: { color: COLORS.text },
  plain: { backgroundColor: '#252526' },
  plainText: { color: '#000' },
});
export function X() { return <View style={styles.primary} />; }
`);
  assert.match(r.text, /primary: \{ backgroundColor: t\.c\('accent', COLORS\.accent\) \}/);
  assert.match(r.text, /primaryText: \{ color: t\.c\('textInverse', '#000'\) \}/);
  assert.match(r.text, /dangerText: \{ color: t\.c\('textInverse', COLORS\.text\) \}/);
  assert.match(r.text, /plainText: \{ color: '#000' \}/);
});

test('an accent-tinted fill and its border are translucent accent, a danger press tint is a shade, so text on them is plain text', () => {
  const r = run(`const styles = StyleSheet.create({
  card: { backgroundColor: '#12332d', borderColor: '#1f5a4e' },
  cardText: { color: '#d4d4d4' },
  pressed: { backgroundColor: '#3a1f1f' },
  sub: { color: '#9bd' },
});
export function X() { return <View style={styles.card} />; }
`);
  assert.match(r.text, /backgroundColor: t\.a\('accent', 0\.2, '#12332d'\)/);
  assert.match(r.text, /borderColor: t\.a\('accent', 0\.4, '#1f5a4e'\)/);
  assert.match(r.text, /cardText: \{ color: t\.c\('text', '#d4d4d4'\) \}/);
  assert.match(r.text, /pressed: \{ backgroundColor: t\.a\('shade', 0\.12, '#3a1f1f'\) \}/);
  assert.match(r.text, /sub: \{ color: t\.c\('textMuted', '#9bd'\) \}/);
});

test('a sheet that is already a makeStyles factory gets its remaining colours themed with its own parameter name, and a re-run changes nothing', () => {
  const src = `export const useStyles = makeStyles((th) => ({
  a: { color: th.c('text', '#bbb'), backgroundColor: '#1e1e1e' },
  b: { borderColor: COLORS.border },
}));
export function X() { const styles = useStyles(); return <View style={styles.a} />; }
`;
  const r = run(src);
  assert.match(r.text, /backgroundColor: th\.c\('surface\d', '#1e1e1e'\)/);
  assert.match(r.text, /borderColor: th\.c\('border', COLORS\.border\)/);
  assert.equal((r.text.match(/makeStyles\(/g) ?? []).length, 1);
  assert.doesNotMatch(r.text, /useUseStyles/);
  assert.equal(run(r.text).text, r.text);
});

test('a colour-only style named for a state (textSelected) sits on the style of the same state that has the fill (chipSelected)', () => {
  const r = run(`const styles = StyleSheet.create({
  chip: { backgroundColor: '#2a2a2a' },
  chipSelected: { backgroundColor: '#0e639c' },
  text: { color: '#d4d4d4' },
  textSelected: { color: '#ffffff' },
  other: { color: '#ffffff' },
});
export function X() { return <View style={styles.chip} />; }
`);
  assert.match(r.text, /textSelected: \{ color: t\.c\('textInverse', '#ffffff'\) \}/);
  assert.match(r.text, /text: \{ color: t\.c\('text', '#d4d4d4'\) \}/);
  assert.match(r.text, /other: \{ color: t\.c\('text', '#ffffff'\) \}/);
});

test('a modal backdrop written as eight hex digits is the shade or tint token at that alpha; another colour with an alpha is still left', () => {
  const r = run(`const styles = StyleSheet.create({
  dim: { backgroundColor: '#000000aa' },
  veil: { backgroundColor: '#ffffff80' },
  odd: { backgroundColor: '#12345680' },
});
export function X() { return <View style={styles.dim} />; }
`);
  assert.match(r.text, /dim: \{ backgroundColor: t\.a\('shade', 0\.67, '#000000aa'\) \}/);
  assert.match(r.text, /veil: \{ backgroundColor: t\.a\('tint', 0\.5, '#ffffff80'\) \}/);
  assert.match(r.text, /odd: \{ backgroundColor: '#12345680' \}/);
});

test('the world map chrome greys take a role per kind of surface (border, text, fill) and its golds are warn', () => {
  assert.deepEqual(classifyLiteral('#8a94a0', 'border'), { call: 'c', token: 'border' });
  assert.deepEqual(classifyLiteral('#8a94a0', 'text'), { call: 'c', token: 'textMuted' });
  assert.deepEqual(classifyLiteral('#2b333d', 'bg'), { call: 'c', token: 'surface3' });
  assert.deepEqual(classifyLiteral('#e9ecef', 'text'), { call: 'c', token: 'text' });
  assert.deepEqual(classifyLiteral('#e9ecef', 'text', { fill: 'accent' }), { call: 'c', token: 'textInverse' });
  assert.deepEqual(classifyLiteral('#f0c36d', 'text'), { call: 'c', token: 'warn' });
});

test('the book editor tag chip and disabled fill, the bluish secondary greys and the default link blue have a role', () => {
  assert.deepEqual(classifyLiteral('#1e2a36', 'bg'), { call: 'c', token: 'surface3' });
  assert.deepEqual(classifyLiteral('#334155', 'bg'), { call: 'c', token: 'surface3' });
  assert.deepEqual(classifyLiteral('#7a7a8a', 'text'), { call: 'c', token: 'textMuted' });
  assert.deepEqual(classifyLiteral('#a0a0b0', 'text'), { call: 'c', token: 'textMuted' });
  assert.deepEqual(classifyLiteral('#0a7ea4', 'text'), { call: 'c', token: 'accent' });
});
