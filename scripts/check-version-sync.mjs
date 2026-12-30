#!/usr/bin/env node
/**
 * Fail CI when version declarations drift across package.json, Tauri, Cargo,
 * Android, Homebrew, WinGet, SECURITY.md and user-facing docs.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));
const expected = String(pkg.version || '').trim();
const errors = [];

if (!/^\d+\.\d+\.\d+/.test(expected)) {
  errors.push(`package.json has invalid version: ${expected}`);
}

const patterns = [
  ['src-tauri/tauri.conf.json', /"version"\s*:\s*"([^"]+)"/],
  ['src-tauri/Cargo.toml', /^version\s*=\s*"([^"]+)"/m],
  ['android/app/build.gradle', /versionName\s+"([^"]+)"/],
  ['packaging/homebrew/echoshelf.rb', /^\s*version\s+"([^"]+)"/m],
  ['packaging/winget/EchoShelf.yaml', /^PackageVersion:\s*(\S+)/m],
];

for (const [file, re] of patterns) {
  if (!fs.existsSync(path.join(root, file))) {
    errors.push(`Missing version source: ${file}`);
    continue;
  }
  const m = read(file).match(re);
  if (!m) errors.push(`${file}: version declaration not found`);
  else if (m[1] !== expected) errors.push(`${file}: ${m[1]} != package.json ${expected}`);
}

const changelog = read('CHANGELOG.md');
const escaped = expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const heading = changelog.match(new RegExp(`^## \\[${escaped}\\]`, 'm'));
if (!heading) {
  errors.push(`CHANGELOG.md: missing entry "## [${expected}]" required by release notes`);
} else {
  const rest = changelog.slice(heading.index + heading[0].length);
  const nextHeading = rest.search(/^## \[/m);
  const body = (nextHeading === -1 ? rest : rest.slice(0, nextHeading)).trim();
  if (!body) errors.push(`CHANGELOG.md: entry [${expected}] is empty`);
}

const [major, minor] = expected.split('.');
const security = read('SECURITY.md');
if (!security.includes(`\`${major}.${minor}.x\``)) {
  errors.push(`SECURITY.md: supported version should include \`${major}.${minor}.x\``);
}

for (const file of ['README.md', 'README.zh-CN.md', 'docs/ARCHITECTURE.md']) {
  const head = read(file).split('\n').slice(0, 45).join('\n');
  const found = head.match(/\bv(\d+\.\d+)\b/g) || [];
  for (const tag of found) {
    if (tag !== `v${major}.${minor}`) {
      errors.push(`${file}: stale version heading ${tag} (expected v${major}.${minor})`);
    }
  }
}

const winget = read('packaging/winget/EchoShelf.yaml');
for (const expectedRef of [`tag/v${expected}`, `download/v${expected}/`]) {
  if (!winget.includes(expectedRef)) {
    errors.push(`packaging/winget/EchoShelf.yaml: missing ${expectedRef}`);
  }
}

if (errors.length > 0) {
  console.error('[check:versions] FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`[check:versions] OK — all declarations match ${expected}`);
