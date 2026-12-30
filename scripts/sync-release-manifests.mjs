#!/usr/bin/env node
/**
 * Release manifest sync/check tool (P2-12).
 *
 * Single source of truth = package.json "version".
 * Usage:
 *   node scripts/sync-release-manifests.mjs           # check (CI gate), exit 1 on mismatch
 *   node scripts/sync-release-manifests.mjs --write   # update all manifests in place
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const write = process.argv.includes('--write');

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`[release-sync] package.json version "${version}" is not x.y.z`);
  process.exit(1);
}
const tag = `v${version}`;
const [major, minor, patch] = version.split('.').map((n) => parseInt(n, 10));
// Legacy convention (2.5.0 -> 250, 2.9.0 -> 290) collides once minor >= 10
// (2.10.0 would compute 300, below the already-shipped 290). From 2.10.0 onward
// use major * 1000 + minor * 10 + patch (2.10.0 -> 2100, 2.11.0 -> 2110, 2.12.0 -> 2120) so
// Android versionCode stays strictly increasing.
const versionCode =
  major >= 3 || minor >= 10
    ? major * 1000 + minor * 10 + patch
    : major * 100 + minor * 10 + patch;

const syncers = [
  {
    file: 'src-tauri/tauri.conf.json',
    sync: (s) => s.replace(/("version"\s*:\s*")[^"]+(")/, `$1${version}$2`),
  },
  {
    file: 'src-tauri/Cargo.toml',
    sync: (s) => s.replace(/^version\s*=\s*"[^"]+"/m, `version = "${version}"`),
  },
  {
    file: 'android/app/build.gradle',
    sync: (s) =>
      s
        .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
        .replace(/versionName\s+"[^"]+"/, `versionName "${version}"`),
  },
  {
    file: 'ios/App/App.xcodeproj/project.pbxproj',
    sync: (s) =>
      s
        .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`)
        .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${versionCode};`),
  },
  {
    file: 'packaging/winget/EchoShelf.yaml',
    sync: (s) =>
      s
        .replace(/Release v\d+\.\d+\.\d+ before submitting/, `Release ${tag} before submitting`)
        .replace(/^PackageVersion: .+$/m, `PackageVersion: ${version}`)
        .replace(
          /releases\/tag\/v\d+\.\d+\.\d+/g,
          `releases/tag/${tag}`
        )
        .replace(
          /releases\/download\/v\d+\.\d+\.\d+\/EchoShelf_[0-9.]+_x64-setup\.exe/g,
          `releases/download/${tag}/EchoShelf_${version}_x64-setup.exe`
        ),
  },
  {
    file: 'packaging/homebrew/echoshelf.rb',
    sync: (s) => s.replace(/^(\s*version\s+")[^"]+(")/m, `$1${version}$2`),
  },
  {
    file: 'SECURITY.md',
    sync: (s) => s.replace(/`\d+\.\d+\.x`/g, `\`${major}.${minor}.x\``),
  },
  {
    file: 'package-lock.json',
    sync: (s) => {
      const lock = JSON.parse(s);
      lock.version = version;
      if (lock.packages && lock.packages['']) lock.packages[''].version = version;
      return JSON.stringify(lock, null, 2) + '\n';
    },
  },
];

let mismatches = 0;
for (const { file, sync } of syncers) {
  const full = path.join(root, file);
  const before = fs.readFileSync(full, 'utf8');
  const after = sync(before);
  if (before !== after) {
    mismatches++;
    if (write) {
      fs.writeFileSync(full, after);
      console.log(`[release-sync] updated ${file}`);
    } else {
      console.error(`[release-sync] OUT OF SYNC: ${file}`);
    }
  }
}

if (write) {
  console.log(`[release-sync] done for ${tag} (versionCode ${versionCode})`);
  process.exit(0);
}
if (mismatches > 0) {
  console.error(
    `\n[release-sync] ${mismatches} manifest(s) out of sync with package.json (${version}). Run: npm run sync:release`
  );
  process.exit(1);
}
console.log(`[release-sync] all manifests match ${tag} (versionCode ${versionCode})`);
