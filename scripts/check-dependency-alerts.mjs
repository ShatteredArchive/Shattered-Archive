#!/usr/bin/env node
// Which Dependabot alerts does the lockfile still match, and does any override pin a flagged version?
//
//   gh api --paginate "repos/<owner>/<repo>/dependabot/alerts?state=open&per_page=100" > alerts.json
//   node scripts/check-dependency-alerts.mjs --alerts alerts.json                 report only
//   node scripts/check-dependency-alerts.mjs --alerts alerts.json --must-clear tar,sharp
//   node scripts/check-dependency-alerts.mjs --alerts alerts.json --allow-open 175,188
//   node scripts/check-dependency-alerts.mjs --alerts alerts.json --snapshot alerts-compact.json
//
// Exit 0 = the gate passed (or report only), 1 = the gate failed, 2 = bad arguments or unreadable input.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const FIELDS = ['number', 'severity', 'package', 'range', 'fixed', 'ghsa'];

/** Reads the raw API answer (one array, or several from --paginate) or the compact form this script writes. */
export function readAlerts(text) {
  // trim() also drops the byte-order mark PowerShell puts on files it saves
  const trimmed = text.trim();
  let list;
  try {
    list = JSON.parse(trimmed);
  } catch {
    list = JSON.parse(`[${trimmed.replace(/\]\s*\[/g, '],[')}]`).flat();
  }
  if (!Array.isArray(list)) throw new Error('the alert list is not an array');
  return list
    .filter((a) => !a?.state || a.state === 'open')
    .map((a) => {
      const alert = a?.security_vulnerability
        ? {
            number: a.number,
            severity: a.security_advisory?.severity,
            package: a.dependency?.package?.name,
            range: a.security_vulnerability.vulnerable_version_range,
            fixed: a.security_vulnerability.first_patched_version?.identifier ?? null,
            ghsa: a.security_advisory?.ghsa_id,
          }
        : a;
      const missing = FIELDS.filter((f) => alert?.[f] === undefined);
      if (missing.length) throw new Error(`an alert has no ${missing.join(', ')}`);
      return Object.fromEntries(FIELDS.map((f) => [f, alert[f]]));
    });
}

function parts(version) {
  const [core, ...pre] = version.split('+')[0].split('-');
  return { numbers: core.split('.').map((n) => Number(n) || 0), pre: pre.join('-') };
}

export function compareVersions(a, b) {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.numbers[i] ?? 0) - (y.numbers[i] ?? 0);
    if (d) return Math.sign(d);
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  return x.pre < y.pre ? -1 : 1;
}

/** `range` as GitHub writes it: comparisons joined by commas, all of which must hold. */
export function inRange(version, range) {
  return range.split(',').every((clause) => {
    const m = clause.trim().match(/^(<=|>=|<|>|=)\s*(\S+)$/);
    if (!m) throw new Error(`a range this script does not understand: ${range}`);
    const d = compareVersions(version, m[2]);
    return { '<=': d <= 0, '>=': d >= 0, '<': d < 0, '>': d > 0, '=': d === 0 }[m[1]];
  });
}

/** Every resolved version of every package, from the `packages:` sections of a pnpm lockfile. */
export function lockVersions(text) {
  const versions = new Map();
  let inPackages = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line)) {
      inPackages = line.startsWith('packages:');
      continue;
    }
    if (!inPackages) continue;
    const m = line.match(/^ {2}'?((?:@[^/'@]+\/)?[^@'/ ]+)@([^'():]+)'?:\s*$/);
    if (!m) continue;
    if (!versions.has(m[1])) versions.set(m[1], new Set());
    versions.get(m[1]).add(m[2]);
  }
  return versions;
}

/** The entries of the `overrides:` block of pnpm-workspace.yaml. */
export function readOverrides(text) {
  const overrides = [];
  let inside = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line) && !line.startsWith('#')) {
      inside = line.startsWith('overrides:');
      continue;
    }
    if (!inside) continue;
    const m = line.match(/^ {2}(?!#)(['"]?)([^'":]+)\1:\s*(['"]?)([^'"#]+?)\3\s*(?:#.*)?$/);
    if (!m) continue;
    const selector = m[2];
    const target = selector.slice(selector.lastIndexOf('>') + 1);
    const at = target.lastIndexOf('@');
    overrides.push({ selector, name: at > 0 ? target.slice(0, at) : target, version: m[4] });
  }
  return overrides;
}

/** Alerts that at least one resolved copy still matches, each with the matching versions. */
export function openAlerts(alerts, versions) {
  const open = [];
  for (const alert of alerts) {
    const hit = [...(versions.get(alert.package) ?? [])].filter((v) => inRange(v, alert.range));
    if (hit.length) open.push({ ...alert, versions: hit.sort(compareVersions) });
  }
  return open;
}

/** Overrides whose exact version is itself inside a flagged range. */
export function staleOverrides(overrides, alerts) {
  return overrides.filter(
    (o) => /^\d+\.\d+\.\d+/.test(o.version) && alerts.some((a) => a.package === o.name && inRange(o.version, a.range)),
  );
}

export function evaluate({ alerts, versions, overrides, mustClear, allowOpen }) {
  const open = openAlerts(alerts, versions);
  const stale = staleOverrides(overrides, alerts);
  const failures = [];
  for (const name of mustClear ?? []) {
    if (!alerts.some((a) => a.package === name)) failures.push(`${name}: no alert names it (misspelt?)`);
    const numbers = open.filter((a) => a.package === name).map((a) => a.number);
    if (numbers.length) failures.push(`${name}: still open (${numbers.join(', ')})`);
    for (const o of stale.filter((s) => s.name === name)) failures.push(`override ${o.selector} pins a flagged ${o.version}`);
  }
  if (allowOpen) {
    const extra = open.filter((a) => !allowOpen.includes(a.number)).map((a) => a.number);
    if (extra.length) failures.push(`open and not allowed: ${extra.join(', ')}`);
    for (const o of stale) failures.push(`override ${o.selector} pins a flagged ${o.version}`);
  }
  return { open, stale, failures: [...new Set(failures)] };
}

function report({ open, stale, failures }, total) {
  const lines = [`dependency alerts: ${open.length} of ${total} still open, ${stale.length} stale override(s)`];
  const byPackage = new Map();
  for (const a of open) byPackage.set(a.package, [...(byPackage.get(a.package) ?? []), a]);
  for (const [name, list] of byPackage) {
    const found = [...new Set(list.flatMap((a) => a.versions))].join(', ');
    lines.push(`  OPEN      ${name} ${found}: ${list.map((a) => a.number).join(', ')}`);
  }
  for (const o of stale) lines.push(`  OVERRIDE  ${o.selector} -> ${o.version} is inside a flagged range`);
  for (const f of failures) lines.push(`  FAIL      ${f}`);
  return lines.join('\n');
}

export function main(argv, { log = console.log, error = console.error } = {}) {
  const options = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i];
    if (!['--alerts', '--must-clear', '--allow-open', '--snapshot', '--root'].includes(name) || argv[i + 1] === undefined) {
      error(`bad argument: ${name}`);
      return 2;
    }
    options[name.slice(2)] = argv[i + 1];
  }
  if (!options.alerts) {
    error('--alerts <file> is required');
    return 2;
  }
  try {
    const alerts = readAlerts(fs.readFileSync(options.alerts, 'utf8'));
    if (options.snapshot) {
      fs.writeFileSync(options.snapshot, `[\n${alerts.map((a) => JSON.stringify(a)).join(',\n')}\n]\n`);
      log(`wrote ${alerts.length} alert(s) to ${options.snapshot}`);
    }
    const root = options.root ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
    const list = (value) => value?.split(',').map((s) => s.trim()).filter(Boolean);
    const result = evaluate({
      alerts,
      versions: lockVersions(fs.readFileSync(path.join(root, 'pnpm-lock.yaml'), 'utf8')),
      overrides: readOverrides(fs.readFileSync(path.join(root, 'pnpm-workspace.yaml'), 'utf8')),
      mustClear: list(options['must-clear']),
      allowOpen: list(options['allow-open'])?.map(Number),
    });
    log(report(result, alerts.length));
    return result.failures.length ? 1 : 0;
  } catch (err) {
    error(`cannot check: ${err.message}`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exit(main(process.argv.slice(2)));
}
