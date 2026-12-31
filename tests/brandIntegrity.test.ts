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

describe('EchoShelf · 回声 Integrated Brand Identity, Book+Soundwave Logo & Compatibility', () => {
  it('defines official brand HEX tokens (Wave Blue + Terracotta) and Book+Soundwave logo params in tokens.json & CSS', () => {
    const tokensRaw = fs.readFileSync(path.join(ROOT, 'assets/themes/tokens.json'), 'utf8');
    const tokens = JSON.parse(tokensRaw);
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

    const expectedUiHex = [
      '#4F46E5',
      '#4338CA',
      '#6366F1',
      '#38BDF8',
      '#C45D35',
      '#A34128',
      '#F7F3EB',
      '#FFFCF7',
      '#252321',
      '#827D75',
      '#345448',
      '#17191D',
      '#23262B',
    ];
    for (const hex of expectedUiHex) {
      expect(tokensRaw.toUpperCase()).toContain(hex);
      expect(css.toUpperCase()).toContain(hex);
    }
    expect(tokens.brand.fullName).toBe('EchoShelf · 回声');
    expect(tokens.logo.design).toBe('book-soundwave-fusion');
    expect(tokens.logo.wavePrimary).toBe('#4F46E5');
    expect(tokens.logo.waveAccent).toBe('#C45D35');
    expect(tokens.logo.canvasFillRatio).toBeGreaterThanOrEqual(0.94);
    expect(tokens.logo.subjectWidthRatio).toBeGreaterThanOrEqual(0.78);
    expect(tokens.logo.subjectWidthRatio).toBeLessThanOrEqual(0.82);
  });

  it('ships complete finalized Scheme B SVG vectors with 3 optical grades and removes obsolete drafts', () => {
    const requiredSvgs = [
      'assets/brand/logo.svg',
      'assets/brand/logo-32px.svg',
      'assets/brand/logo-16px.svg',
      'assets/brand/logo-flat.svg',
      'assets/brand/logo-light.svg',
      'assets/brand/logo-dark.svg',
      'assets/brand/logo-mono.svg',
      'assets/brand/wordmark.svg',
      'assets/brand/brand-horizontal.svg',
      'assets/brand/brand-vertical.svg',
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

    // Main logo matches Book + Soundwave Fusion (#252321, #4F46E5, #C45D35) with no notehead ellipses
    const mainLogo = fs.readFileSync(path.join(ROOT, 'assets/brand/logo.svg'), 'utf8');
    expect(mainLogo).toContain('#252321');
    expect(mainLogo).toContain('#4F46E5');
    expect(mainLogo).toContain('#C45D35');
    expect(mainLogo).not.toContain('<ellipse');

    // Deprecated legacy concept drafts cleaned up
    expect(fs.existsSync(path.join(ROOT, 'assets/brand/concepts'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'assets/marketing/logo-concepts-comparison.png'))).toBe(false);
  });

  it('ships all 10 exact PNG icon sizes plus genuine 8-layer Windows ICO & macOS ICNS', () => {
    const sizes = [16, 24, 32, 48, 64, 96, 128, 256, 512, 1024];
    for (const sz of sizes) {
      const dims = readPngDimensions(path.join(ROOT, `assets/icons/icon-${sz}.png`));
      expect(dims).toEqual({ width: sz, height: sz });
    }

    // Genuine Windows ICO magic (00 00 01 00) + 8 resolution layers (16..256)
    for (const rel of ['assets/icons/icon.ico', 'src-tauri/icons/icon.ico']) {
      const ico = fs.readFileSync(path.join(ROOT, rel));
      expect(ico.readUInt16LE(0)).toBe(0);
      expect(ico.readUInt16LE(2)).toBe(1);
      expect(ico.readUInt16LE(4)).toBe(8);
    }

    // Genuine Apple ICNS magic ('icns')
    for (const rel of ['assets/icons/icon.icns', 'src-tauri/icons/icon.icns']) {
      const icns = fs.readFileSync(path.join(ROOT, rel));
      expect(icns.subarray(0, 4).toString('ascii')).toBe('icns');
      expect(icns.length).toBeGreaterThan(20_000);
    }

    // GitHub Social Preview exact 1280x640
    expect(readPngDimensions(path.join(ROOT, 'assets/marketing/social-preview-1280x640.png'))).toEqual({
      width: 1280,
      height: 640,
    });
  });

  it('preserves app identifiers, NSIS installer icon and updater config for zero-data-loss upgrades', () => {
    const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
    const tauriConf = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8')
    );
    expect(tauriConf.identifier).toBe('io.github.ahzhangjing.echoshelf');
    expect(tauriConf.productName).toBe('EchoShelf');
    expect(tauriConf.version).toBe(version);
    expect(tauriConf.app.windows[0].title).toBe('EchoShelf · 回声');
    expect(tauriConf.bundle.windows.nsis.installerIcon).toBe('icons/icon.ico');
    expect(tauriConf.plugins.updater.pubkey).toBeTruthy();

    const gradle = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf8');
    expect(gradle).toContain('applicationId "io.github.ahzhangjing.echoshelf"');
    expect(gradle).toContain(`versionName "${version}"`);

    // iOS Capacitor native project integrity (bundle ID, audio background mode, NativeTts AVSpeech, 1024x1024 opaque RGB AppIcon)
    const iosPbx = fs.readFileSync(path.join(ROOT, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
    const iosPlist = fs.readFileSync(path.join(ROOT, 'ios/App/App/Info.plist'), 'utf8');
    const iosCapView = fs.readFileSync(path.join(ROOT, 'ios/App/App/CapacitorView.swift'), 'utf8');
    expect(iosPbx).toContain('PRODUCT_BUNDLE_IDENTIFIER = io.github.ahzhangjing.echoshelf');
    expect(iosPbx).toContain(`MARKETING_VERSION = ${version}`);
    expect(iosPbx).toContain('MediaSessionBridge.swift in Sources');
    expect(iosPlist).toContain('<string>audio</string>');
    expect(iosCapView).toContain('AVSpeechSynthesizer');
    expect(iosCapView).toContain('NativeTtsPlugin');
    const iosIconBuf = fs.readFileSync(
      path.join(ROOT, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')
    );
    expect(iosIconBuf.readUInt32BE(16)).toBe(1024);
    expect(iosIconBuf.readUInt32BE(20)).toBe(1024);
    expect(iosIconBuf.readUInt8(25)).toBe(2); // Apple-required opaque RGB PNG (no alpha channel)

    // iOS LaunchScreen splash imageset (all 3 scales synced, 2732x2732 opaque RGB PNG)
    const iosSplashFiles = [
      'splash-2732x2732.png',
      'splash-2732x2732-1.png',
      'splash-2732x2732-2.png',
    ];
    for (const splashFile of iosSplashFiles) {
      const splashBuf = fs.readFileSync(
        path.join(ROOT, 'ios/App/App/Assets.xcassets/Splash.imageset', splashFile)
      );
      expect(splashBuf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect(splashBuf.readUInt32BE(16)).toBe(2732);
      expect(splashBuf.readUInt32BE(20)).toBe(2732);
      expect(splashBuf.readUInt8(25)).toBe(2); // Opaque RGB PNG
    }

    // Developer package manager manifests, AltStore source & official landing page
    const brewCask = fs.readFileSync(path.join(ROOT, 'packaging/homebrew/echoshelf.rb'), 'utf8');
    const wingetYaml = fs.readFileSync(path.join(ROOT, 'packaging/winget/EchoShelf.yaml'), 'utf8');
    expect(brewCask).toContain(`version "${version}"`);
    expect(wingetYaml).toContain(`PackageVersion: ${version}`);

    const altSource = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'public/altstore-source.json'), 'utf8')
    );
    expect(altSource.apps[0].bundleIdentifier).toBe('io.github.ahzhangjing.echoshelf');
    expect(altSource.apps[0].versions.length).toBeGreaterThanOrEqual(1);
    expect(fs.existsSync(path.join(ROOT, 'public/home/index.html'))).toBe(true);
  });

  it('has zero broken local asset or doc links in README.md, README.zh-CN.md & BRAND_GUIDELINES.md', () => {
    const docs = ['README.md', 'README.zh-CN.md', 'BRAND_GUIDELINES.md'];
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
