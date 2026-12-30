import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ZH_DICT, ensureLocaleLoaded, translate } from '../src/i18n';
import { EN_DICT } from '../src/i18n/en';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const CJK = /[\u4e00-\u9fff]/;

const P2_11_FILES = [
  'src/views/ImmersivePlayerView.tsx',
  'src/components/PlayerWorkspace.tsx',
  'src/views/BookshelfView.tsx',
  'src/components/FloatingMiniBar.tsx',
  'src/App.tsx',
];

describe('P2-11 English mode has no hardcoded Chinese residuals', () => {
  it('all five UI entry files route every visible string through t() (no CJK literals left)', () => {
    for (const rel of P2_11_FILES) {
      const src = read(rel);
      const matches = src.match(/[\u4e00-\u9fff]+/g) ?? [];
      expect(matches, `${rel} still contains CJK literals: ${matches.slice(0, 5).join(', ')}`).toEqual([]);
    }
  });

  it('EN_DICT is free of CJK characters (except intentional language-name labels)', () => {
    const allowed = new Set(['prefs.langZh', 'app.langToggle']);
    for (const [key, value] of Object.entries(EN_DICT)) {
      if (allowed.has(key)) continue;
      expect(CJK.test(value), `EN_DICT["${key}"] = "${value}"`).toBe(false);
    }
  });

  it('ZH_DICT and EN_DICT share the same key set and support {param} interpolation', async () => {
    expect(Object.keys(EN_DICT).sort()).toEqual(Object.keys(ZH_DICT).sort());
    await ensureLocaleLoaded('en');
    expect(translate('en', 'player.chapterOf', { current: 2, total: 9 })).toBe('Ch 2 / 9');
    expect(translate('zh', 'player.chapterOf', { current: 2, total: 9 })).toBe('第 2 / 9 章');
    expect(translate('en', 'player.voiceBound', { name: 'Xiaoxiao' })).toContain('Xiaoxiao');
  });

  it('no view or component hardcodes bilingual prose in isEn ternaries', () => {
    const files: string[] = [];
    const collect = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) collect(full);
        else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes('.test.')) files.push(full);
      }
    };
    collect(path.join(root, 'src'));
    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8');
      // Structured data lookups (`isEn ? item.en : item.zh`) and locale conversions
      // (`isEn ? 'en' : 'zh'`) remain allowed; hardcoded prose does not.
      expect(src, path.relative(root, file)).not.toMatch(
        /isEn\s*\?\s*(?:(['"])(?!(?:en|zh)\1).{3,}\1|`)/
      );
    }
  });
});

describe('P2-10 accessibility structure', () => {
  it('bookshelf cards use semantic <button> targets and aria-labels instead of clickable div/h3', () => {
    const shelf = read('src/views/BookshelfView.tsx');
    const cards = read('src/views/bookshelf/BookCards.tsx');
    expect(shelf).not.toMatch(/<h3[^>]*\n\s*onClick=/);
    expect(shelf).not.toMatch(/<div\s+onClick=/);
    expect(cards).not.toMatch(/<h3[^>]*\n\s*onClick=/);
    expect(cards).not.toMatch(/<div\s+onClick=/);
    expect(cards).toContain("t('reader.openAria'");
    expect(cards).toContain("aria-label={isSelected ? t('shelf.unselectBook') : t('shelf.selectBook')}");
  });

  it('list-view action buttons expose aria-labels', () => {
    const cards = read('src/views/bookshelf/BookCards.tsx');
    const listPart = cards.slice(cards.indexOf('export const BookListRow'));
    expect(listPart).toContain("aria-label={t('shelf.editAria'");
    expect(listPart).toContain("aria-label={t('reader.openAria'");
    expect(listPart).toContain("aria-label={t('shelf.removeAria'");
  });

  it('player popovers expose aria-expanded and close on Escape', () => {
    const player = read('src/components/PlayerWorkspace.tsx');
    for (const id of ['speed', 'sleep', 'voice', 'fx']) {
      expect(player).toContain(`aria-expanded={openPopover === '${id}'}`);
    }
    expect(player).toContain('aria-haspopup="true"');
    expect(player).toContain("e.key === 'Escape'");
  });

  it('floating mini bar buttons carry accessible labels', () => {
    const bar = read('src/components/FloatingMiniBar.tsx');
    expect(bar).toContain("aria-label={t('mini.openPlayer')}");
    expect(bar).toContain("aria-label={t('mini.closeBar')}");
  });

  it('onboarding modal is an interactive 4-step dialog with Esc close and focus trap', () => {
    const onb = read('src/components/OnboardingModal.tsx');
    expect(onb).toContain('aria-modal="true"');
    expect(onb).toContain("e.key === 'Escape'");
    expect(onb).toContain("e.key !== 'Tab'");
    expect(onb).toContain('playBook(selectedBook.id');
    expect(onb).toContain('previewVoice');
    expect(onb).toContain('setActiveTab(\'companion\')');
  });

  it('every translate()/t() call passes all required {placeholder} params defined in ZH_DICT and EN_DICT', () => {
    const requiredParams = new Map<string, string[]>();
    for (const [key, zhVal] of Object.entries(ZH_DICT)) {
      const enVal = EN_DICT[key as keyof typeof EN_DICT] ?? '';
      const phs = Array.from(
        new Set([
          ...(zhVal.match(/\{([a-zA-Z0-9_]+)\}/g) ?? []).map((x) => x.slice(1, -1)),
          ...(enVal.match(/\{([a-zA-Z0-9_]+)\}/g) ?? []).map((x) => x.slice(1, -1)),
        ])
      );
      if (phs.length > 0) requiredParams.set(key, phs);
    }

    const walkTs = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkTs(full));
        else if (/\.(ts|tsx)$/.test(full) && !full.includes(`${path.sep}i18n${path.sep}`)) {
          out.push(full);
        }
      }
      return out;
    };

    const issues: string[] = [];
    const callRe = /(?:translate\([^,]+,\s*|\bt\()\s*'([^']+)'(?:\s*,\s*\{([^}]*)\})?/g;
    for (const file of walkTs(path.join(root, 'src'))) {
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(callRe)) {
        const key = m[1];
        const req = requiredParams.get(key);
        if (!req) continue;
        const argsStr = m[2] ?? '';
        for (const p of req) {
          if (!new RegExp(`\\b${p}\\b`).test(argsStr)) {
            const rel = path.relative(root, file);
            issues.push(`${rel}: key "${key}" missing param {${p}}`);
          }
        }
      }
    }
    expect(issues).toEqual([]);
  });
});
