#!/usr/bin/env node
/**
 * Pre-release gate: run every local check that has broken a release before tagging.
 *
 * Usage:
 *   node scripts/preflight-release.mjs          # full gate (includes e2e)
 *   node scripts/preflight-release.mjs --quick  # skip e2e smoke tests
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const quick = process.argv.includes('--quick');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const tag = `v${pkg.version}`;

const steps = [
  ['Version consistency', ['node', 'scripts/check-version-sync.mjs']],
  ['Tauri CSP script hash', ['node', 'scripts/check-csp-hash.mjs']],
  ['Release manifests', ['node', 'scripts/sync-release-manifests.mjs']],
  ['Dependency audit', ['npm', 'audit', '--audit-level=high', '--registry=https://registry.npmjs.org']],
  ['Lint (Biome)', ['npm', 'run', 'lint']],
  ['Typecheck', ['npm', 'run', 'typecheck']],
  ['Unit tests + coverage', ['npm', 'run', 'coverage']],
];
if (!quick) steps.push(['E2E smoke tests', ['npm', 'run', 'test:e2e']]);

console.log(`[preflight] EchoShelf ${tag} (${quick ? 'quick' : 'full'})`);
const failures = [];
for (const [name, cmd] of steps) {
  console.log(`\n=== ${name} ===`);
  const result = spawnSync(cmd[0], cmd.slice(1), {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) failures.push(name);
}

console.log('\n=== Remote tag check ===');
const remote = spawnSync('git', ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`], {
  cwd: root,
  encoding: 'utf8',
  timeout: 20_000,
});
if (remote.status !== 0) {
  const reason = remote.error ? remote.error.message : (remote.stderr || '').trim();
  console.warn(`[preflight] WARNING: could not query remote tags (${reason})`);
} else if (remote.stdout.trim()) {
  console.error(`[preflight] FAIL: remote tag ${tag} already exists`);
  failures.push('Remote tag check');
} else {
  console.log(`[preflight] OK: remote tag ${tag} does not exist`);
}

if (failures.length > 0) {
  console.error(`\n[preflight] FAILED (${failures.length}): ${failures.join(', ')}`);
  process.exit(1);
}
console.log(
  '\n[preflight] Reminder: repo-level Homebrew/WinGet manifests are synced; ' +
    'upstream homebrew/cask and microsoft/winget-pkgs PRs still need manual submission.'
);
console.log(`\n[preflight] ALL PASS — ready to tag ${tag}`);
