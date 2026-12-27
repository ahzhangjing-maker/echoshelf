#!/usr/bin/env node
/**
 * Generate honest, version-specific GitHub Release notes from CHANGELOG.md.
 *
 * Usage: node scripts/generate-release-notes.mjs v2.5.0 [output.md]
 * Env:   REPO=owner/repo (optional, default from package.json repository)
 */
import fs from 'node:fs';
import path from 'node:path';

const tag = process.argv[2] || process.env.TAG || process.env.GITHUB_REF_NAME;
const output = process.argv[3];
if (!tag || !/^v\d+\.\d+\.\d+/.test(tag)) {
  console.error('Usage: node scripts/generate-release-notes.mjs <vX.Y.Z> [output.md]');
  process.exit(1);
}

const version = tag.replace(/^v/i, '');
const repo = process.env.REPO || 'ahzhangjing-maker/echoshelf';
const changelogPath = path.resolve('CHANGELOG.md');
if (!fs.existsSync(changelogPath)) {
  console.error('CHANGELOG.md not found at repository root');
  process.exit(1);
}

const changelog = fs.readFileSync(changelogPath, 'utf8');
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const start = changelog.search(new RegExp(`^## \\[${escapeRegExp(version)}\\]`, 'm'));
if (start === -1) {
  console.error(`No CHANGELOG.md entry found for [${version}]. Add release notes before tagging ${tag}.`);
  process.exit(1);
}

const headerEnd = changelog.indexOf('\n', start);
const bodyStart = headerEnd === -1 ? changelog.length : headerEnd + 1;
const rest = changelog.slice(bodyStart);
const nextHeading = rest.search(/^## \[/m);
const notes = (nextHeading === -1 ? rest : rest.slice(0, nextHeading)).trim();
if (!notes) {
  console.error(`CHANGELOG.md entry [${version}] is empty.`);
  process.exit(1);
}

const releaseNotes = [
  `## EchoShelf ${tag}`,
  '',
  notes,
  '',
  '---',
  '',
  '### 安装与校验',
  '- 免安装体验：[在线 PWA](https://ahzhangjing-maker.github.io/echoshelf/)',
  '- 安装包均附 `SHA256SUMS.txt` 与 GitHub Build Provenance 构建溯源证明',
  '- 当前 Windows 安装包为**未签名开源构建**，SmartScreen 放行方式见 [CODE_SIGNING_POLICY.md](https://github.com/' +
    `${repo}/blob/${tag}/CODE_SIGNING_POLICY.md)`,
  `- 完整版本历史：[CHANGELOG.md](https://github.com/${repo}/blob/${tag}/CHANGELOG.md)`,
  '',
].join('\n');

if (output) {
  fs.writeFileSync(path.resolve(output), releaseNotes, 'utf8');
  console.log(`Wrote ${output} (${releaseNotes.length} chars) from CHANGELOG.md [${version}]`);
} else {
  process.stdout.write(releaseNotes);
}
