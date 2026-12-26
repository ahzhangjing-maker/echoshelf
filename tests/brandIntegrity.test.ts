import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('v2.3.0 Brand Visual Identity, Multi-Platform Icons & Upgrade Compatibility', () => {
  it('defines all 10 official brand HEX tokens in tokens.json and src/index.css', () => {
    const tokensRaw = fs.readFileSync(path.join(ROOT, 'assets/themes/tokens.json'), 'utf8');
    const tokens = JSON.parse(tokensRaw);
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

    const expectedHex = [
      '#C45D35',
      '#A34128',
      '#E89459',
      '#F7F3EB',
      '#FFFCF7',
      '#252321',
      '#827D75',
      '#345448',
      '#17191D',
      '#23262B',
    ];
    for (const hex of expectedHex) {
      expect(tokensRaw.toUpperCase()).toContain(hex);
      expect(css.toUpperCase()).toContain(hex);
    }
    expect(tokens.brand.nameEn).toBe('EchoShelf');
    expect(tokens.brand.nameZh).toBe('回声');
    expect(tokens.brand.fullName).toBe('EchoShelf · 回声');
  });

  it('ships complete original SVG brand vectors and 3 concept explorations', () => {
    const requiredSvgs = [
      'assets/brand/logo.svg',
      'assets/brand/logo-flat.svg',
      'assets/brand/logo-16px.svg',
      'assets/brand/logo-light.svg',
      'assets/brand/logo-dark.svg',
      'assets/brand/logo-mono.svg',
      'assets/brand/wordmark.svg',
      'assets/brand/brand-horizontal.svg',
      'assets/brand/brand-vertical.svg',
      'assets/brand/concepts/concept-a.svg',
      'assets/brand/concepts/concept-b.svg',
      'assets/brand/concepts/concept-c.svg',
      'assets/icons/icon.svg',
      'public/favicon.svg',
      'public/icons/icon.svg',
      'public/icons/icon-maskable.svg',
    ];
    for (const rel of requiredSvgs) {
      const full = path.join(ROOT, rel);
      expect(fs.existsSync(full), `missing ${rel}`).toBe(true);
      const text = fs.readFileSync(full, 'utf8');
      expect(text).toContain('<svg');
    }
  });

  it('ships all 10 exact PNG icon sizes plus genuine multi-res Windows ICO & macOS ICNS', () => {
    const sizes = [16, 24, 32, 48, 64, 96, 128, 256, 512, 1024];
    for (const sz of sizes) {
      const dims = readPngDimensions(path.join(ROOT, `assets/icons/icon-${sz}.png`));
      expect(dims).toEqual({ width: sz, height: sz });
    }

    // Genuine Windows ICO magic (00 00 01 00) + 7 resolution layers (NOT a renamed PNG!)
    for (const rel of ['assets/icons/icon.ico', 'src-tauri/icons/icon.ico']) {
      const ico = fs.readFileSync(path.join(ROOT, rel));
      expect(ico.readUInt16LE(0)).toBe(0);
      expect(ico.readUInt16LE(2)).toBe(1);
      expect(ico.readUInt16LE(4)).toBe(7);
    }

    // Genuine Apple ICNS magic ('icns')
    for (const rel of ['assets/icons/icon.icns', 'src-tauri/icons/icon.icns']) {
      const icns = fs.readFileSync(path.join(ROOT, rel));
      expect(icns.subarray(0, 4).toString('ascii')).toBe('icns');
      expect(icns.length).toBeGreaterThan(100_000);
    }

    // GitHub Social Preview exact 1280x640
    expect(readPngDimensions(path.join(ROOT, 'assets/marketing/social-preview-1280x640.png'))).toEqual({
      width: 1280,
      height: 640,
    });
  });

  it('preserves app identifiers and updater config for zero-data-loss upgrades', () => {
    const tauriConf = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8')
    );
    expect(tauriConf.identifier).toBe('io.github.ahzhangjing.echoshelf');
    expect(tauriConf.productName).toBe('EchoShelf');
    expect(tauriConf.version).toBe('2.3.0');
    expect(tauriConf.app.windows[0].title).toBe('EchoShelf · 回声');
    expect(tauriConf.plugins.updater.pubkey).toBeTruthy();

    const gradle = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf8');
    expect(gradle).toContain('applicationId "io.github.ahzhangjing.echoshelf"');
    expect(gradle).toContain('versionName "2.3.0"');
  });

  it('has zero broken local asset or doc links in README.md, README.en.md & BRAND_GUIDELINES.md', () => {
    const docs = ['README.md', 'README.en.md', 'BRAND_GUIDELINES.md'];
    const mdLinkRe = /(?:\]\(|src=")(\.?\/?[^)#"]+)(?:#[^)"]*)?(?:\)|")/g;
    for (const doc of docs) {
      const text = fs.readFileSync(path.join(ROOT, doc), 'utf8');
      let match: RegExpExecArray | null;
      while ((match = mdLinkRe.exec(text)) !== null) {
        const target = match[1].trim();
        if (/^(https?:|mailto:|#)/i.test(target)) continue;
        const resolved = path.resolve(ROOT, target);
        expect(fs.existsSync(resolved), `Broken link "${target}" in ${doc}`).toBe(true);
      }
    }
  });
});
