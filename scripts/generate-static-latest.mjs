/**
 * Generate dist/latest.json — the statically hosted update manifest read by
 * Web / Android / iOS clients before falling back to the GitHub REST API.
 * Run after `vite build` (see .github/workflows/deploy-pages.yml).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const tag = `v${version}`;
const repo = 'ahzhangjing-maker/echoshelf';
const base = `https://github.com/${repo}/releases/download/${tag}`;

const manifest = {
  version,
  notes: `EchoShelf ${tag} 最新版本已发布，包含功能升级与稳定性改进。`,
  publishedAt: new Date().toISOString(),
  releaseUrl: `https://github.com/${repo}/releases/tag/${tag}`,
  apkUrl: `${base}/EchoShelf-${tag}-android.apk`,
  ipaUrl: `${base}/EchoShelf-${tag}-ios-unsigned.ipa`,
};

const outDir = path.join(root, 'dist');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('[latest.json] generated for', version);
