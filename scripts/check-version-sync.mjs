#!/usr/bin/env node
/**
 * Fail CI when version-specific docs / changelog / release metadata drift.
 * Numeric version declarations in manifests are checked by sync-release-manifests.mjs
 * (npm run check:release) to avoid duplicating the same assertions in two scripts.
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
