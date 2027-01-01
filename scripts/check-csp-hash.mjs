#!/usr/bin/env node
/**
 * Verifies that every inline <script> in index.html has its exact SHA-256 hash
 * whitelisted in src-tauri/tauri.conf.json's app.security.csp.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const tauriConf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
const csp = String(tauriConf?.app?.security?.csp ?? '');

const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (inlineScripts.length === 0) {
  console.log('[check-csp-hash] No inline <script> blocks in index.html.');
  process.exit(0);
}

let failed = false;
for (const [idx, match] of inlineScripts.entries()) {
  const digest = `sha256-${crypto.createHash('sha256').update(match[1], 'utf8').digest('base64')}`;
  if (!csp.includes(digest)) {
    console.error(
      `[check-csp-hash] FAIL: index.html inline script #${idx + 1} hash '${digest}' is missing from src-tauri/tauri.conf.json app.security.csp`
    );
    failed = true;
  } else {
    console.log(`[check-csp-hash] OK: inline script #${idx + 1} -> ${digest}`);
  }
}

if (failed) process.exit(1);
