#!/usr/bin/env node
/**
 * Removes web-only artifacts (landing page, AltStore feed, PWA Service Worker)
 * from Capacitor native web bundles after `npx cap sync`, while keeping
 * bundled offline data such as `books/how-to-live-better.json`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const targets = [
  path.join(root, 'ios/App/App/public'),
  path.join(root, 'android/app/src/main/assets/public'),
];

const exactEntries = ['home', 'altstore-source.json', 'sw.js', 'manifest.webmanifest'];

let removedCount = 0;
for (const dir of targets) {
  if (!fs.existsSync(dir)) continue;

  for (const name of exactEntries) {
    const full = path.join(dir, name);
    if (fs.existsSync(full)) {
      fs.rmSync(full, { recursive: true, force: true });
      removedCount += 1;
    }
  }

  for (const entry of fs.readdirSync(dir)) {
    if (/^workbox-.*\.js$/i.test(entry)) {
      fs.rmSync(path.join(dir, entry), { force: true });
      removedCount += 1;
    }
  }
}

console.log(`[prune-native-assets] cleaned ${removedCount} web-only entries from native bundles.`);
