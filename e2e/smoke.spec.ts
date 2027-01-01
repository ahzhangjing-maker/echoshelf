import { expect, test } from '@playwright/test';

const ONBOARDING_KEY = 'echoshelf_onboarding_done_v2';
const SETTINGS_KEY = 'echoshelf_settings_v1';
const BOOKS_KEY = 'echoshelf_books_v1';

test.beforeEach(async ({ page }) => {
  await page.addInitScript((key) => {
    localStorage.setItem(key, '1');
  }, ONBOARDING_KEY);
});

test('loads the bookshelf and navigates primary views', async ({ page }) => {
  await page.goto('/');

  const coreNav = page.locator('nav[aria-label="核心功能"]');
  const subNav = page.locator('nav[aria-label="板块内导航"]');
  await expect(coreNav).toBeVisible();
  await expect(page.locator('input[aria-label="搜索书架书籍"]')).toBeVisible();

  await subNav.getByRole('button', { name: '导入书源' }).click();
  await expect(
    page.getByPlaceholder('粘贴 OPDS 电子书库、开放 JSON 书单或网页文章链接…')
  ).toBeVisible();
  await page.getByRole('button', { name: '本地文件', exact: true }).click();
  await expect(page.getByText('本地电子书拖拽导入')).toBeVisible();

  await coreNav.getByRole('button', { name: '设置' }).click();
  await subNav.getByRole('button', { name: '听读统计' }).click();
  await expect(page.getByRole('button', { name: '导出 JSON 备份' })).toBeVisible();

  await coreNav.getByRole('button', { name: '阅读' }).click();
  await subNav.getByRole('button', { name: '书架' }).click();
  await expect(page.locator('input[aria-label="搜索书架书籍"]')).toBeVisible();
});

test('imports a local TXT book and keeps it across reload', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav[aria-label="板块内导航"]').getByRole('button', { name: '导入书源' }).click();
  await page.getByRole('button', { name: '本地文件', exact: true }).click();

  await page.getByPlaceholder('自定义书名（可选，留空自动识别）').fill('E2E 本地测试书');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'e2e-story.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      '第一章 起点\n\n这是一段用于端到端冒烟测试的正文内容。\n\n第二章 终点\n\nBooks and voices should stay local.',
      'utf-8'
    ),
  });

  // Import switches back to the shelf automatically.
  await expect(page.getByText('E2E 本地测试书').first()).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await expect(page.getByText('E2E 本地测试书').first()).toBeVisible({ timeout: 15_000 });
});

test('exports a JSON backup with all credentials stripped', async ({ page }) => {
  const secrets = {
    tts: 'sk-e2e-tts-secret',
    ai: 'sk-e2e-ai-secret',
    dav: 'e2e-dav-password',
    abs: 'e2e-abs-token',
  };
  await page.addInitScript(
    ({ key, values }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          locale: 'zh',
          ttsConfig: { compatApiKey: values.tts },
          aiConfig: { apiKey: values.ai },
          webdavConfig: { password: values.dav },
          audiobookshelfConfig: { apiToken: values.abs },
        })
      );
    },
    { key: SETTINGS_KEY, values: secrets }
  );

  await page.goto('/');
  await page.locator('nav[aria-label="核心功能"]').getByRole('button', { name: '设置' }).click();
  await page.locator('nav[aria-label="板块内导航"]').getByRole('button', { name: '听读统计' }).click();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 JSON 备份' }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).toBeTruthy();
  const { readFile } = await import('node:fs/promises');
  const raw = await readFile(path as string, 'utf-8');

  const backup = JSON.parse(raw) as {
    app: string;
    books: unknown[];
    settings: {
      ttsConfig: { compatApiKey: string };
      aiConfig: { apiKey: string };
      webdavConfig: { password: string };
      audiobookshelfConfig: { apiToken: string };
    };
  };
  expect(backup.app).toBe('EchoShelf');
  expect(Array.isArray(backup.books)).toBe(true);
  expect(backup.settings.ttsConfig.compatApiKey).toBe('');
  expect(backup.settings.aiConfig.apiKey).toBe('');
  expect(backup.settings.webdavConfig.password).toBe('');
  expect(backup.settings.audiobookshelfConfig.apiToken).toBe('');
  for (const secret of Object.values(secrets)) {
    expect(raw).not.toContain(secret);
  }
});

test('recovers from corrupted localStorage without a blank screen', async ({ page }) => {
  await page.addInitScript((key) => {
    localStorage.setItem(key, '{not-valid-json');
  }, BOOKS_KEY);

  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/');
  await expect(page.locator('nav[aria-label="核心功能"]')).toBeVisible();
  await expect(page.locator('input[aria-label="搜索书架书籍"]')).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('opens an imported book in the reader modal and closes it with Escape', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav[aria-label="板块内导航"]').getByRole('button', { name: '导入书源' }).click();
  await page.getByRole('button', { name: '本地文件', exact: true }).click();

  await page.getByPlaceholder('自定义书名（可选，留空自动识别）').fill('E2E 阅读器测试');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'reader-check.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      '第一章 晨雾\n\n清晨的阳光透过窗帘洒在书桌上，文字安静地等待被听见。\n\n第二章 回声\n\n每一本书都值得拥有自己的声音。',
      'utf-8'
    ),
  });

  await expect(page.getByText('E2E 阅读器测试').first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'E2E 阅读器测试', exact: true }).click();

  const dialog = page.locator('[role="dialog"]');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByText('清晨的阳光透过窗帘洒在书桌上，文字安静地等待被听见。')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden({ timeout: 5_000 });
});

test('switches appearance theme in Settings and persists across reload', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav[aria-label="核心功能"]').getByRole('button', { name: '设置' }).click();

  const themeGroup = page.locator('[role="group"][aria-label="外观主题"]');
  await expect(themeGroup).toBeVisible();

  await themeGroup.getByRole('button', { name: /护眼/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');

  await themeGroup.getByRole('button', { name: /夜读/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'vinyl');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'vinyl');
});

test('lazy-loads English i18n dictionary on demand when switching locale', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav[aria-label="核心功能"]').getByRole('button', { name: '设置' }).click();

  const localeSelect = page.locator('select[aria-label="界面语言"]');
  await expect(localeSelect).toBeVisible();
  await localeSelect.selectOption('en');

  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: 'Reading' }).first()).toBeVisible({ timeout: 10_000 });
});

test('isolates Escape key on search input and opens/closes command palette', async ({ page }) => {
  await page.goto('/');
  const searchInput = page.locator('input[aria-label="搜索书架书籍"]');
  await expect(searchInput).toBeVisible();

  await searchInput.fill('测试关键词');
  await expect(searchInput).toHaveValue('测试关键词');
  await searchInput.press('Escape');
  await expect(searchInput).toHaveValue('');
  await expect(page.locator('nav[aria-label="核心功能"]')).toBeVisible();

  await page.keyboard.press('ControlOrMeta+k');
  const paletteDialog = page.locator('[role="dialog"]');
  await expect(paletteDialog).toBeVisible({ timeout: 5_000 });
  await page.keyboard.press('Escape');
  await expect(paletteDialog).toBeHidden({ timeout: 5_000 });
});

test('exposes OPML batch import controls in Podcasts view', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav[aria-label="核心功能"]').getByRole('button', { name: '播客' }).click();
  await page.getByRole('button', { name: '更多', exact: true }).click();
  await expect(page.getByRole('button', { name: '导入 OPML' })).toBeVisible({ timeout: 10_000 });
});

test('exposes Obsidian and Anki PKM export controls in Notes view', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav[aria-label="板块内导航"]').getByRole('button', { name: '笔记划线' }).click();
  await page.getByRole('button', { name: '更多导出' }).click();
  await expect(page.getByRole('button', { name: /Obsidian/ })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /Anki/ })).toBeVisible();
});

test('renders pre-synthesis estimate card in Audiobook Studio', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav[aria-label="核心功能"]').getByRole('button', { name: '听书' }).click();
  await page.locator('nav[aria-label="板块内导航"]').getByRole('button', { name: '有声制作' }).click();
  await page.getByRole('button', { name: /批量语音合成/ }).click();
  await expect(page.getByText('待合成字数')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('预估接口费用')).toBeVisible();
});

test('exposes Book Mind Map outline, copy, and Markmap export in AI Companion', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav[aria-label="板块内导航"]').getByRole('button', { name: 'AI 伴读' }).click();
  await expect(page.getByRole('heading', { name: '全书思维导图大纲' })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByRole('button', { name: '复制大纲' })).toBeVisible();
  await expect(page.getByRole('button', { name: /导出 Markmap \/ XMind/ })).toBeVisible();
});

test('opens reader full-book search via Cmd/Ctrl+F and exposes custom font import', async ({
  page,
}) => {
  await page.goto('/');
  const seedBookBtn = page.getByRole('button', { name: '高性价比人生指南', exact: true });
  await expect(seedBookBtn).toBeVisible({ timeout: 10_000 });
  await seedBookBtn.click();

  const readerDialog = page.locator('[role="dialog"]').first();
  await expect(readerDialog).toBeVisible({ timeout: 10_000 });

  // Cmd/Ctrl+F must open the in-reader search drawer instead of toggling chrome-hidden mode
  await page.keyboard.press('ControlOrMeta+f');
  await expect(
    readerDialog.locator('input[type="search"], input[placeholder*="搜"]').first()
  ).toBeVisible({ timeout: 5_000 });

  // Open typography settings popover and verify local font import button
  await readerDialog.getByRole('button', { name: /排版|外观|设置/ }).first().click();
  await expect(page.getByText('自定义本地字体')).toBeVisible({ timeout: 5_000 });
  await expect(page.getByRole('button', { name: /导入字体/ })).toBeVisible();
});

test('keeps desktop 1220x840 main content flush right of sidebar with zero right-edge clipping across all pillars', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1220, height: 840 });
  await page.goto('/');

  const nav = page.locator('nav[aria-label="核心功能"]');
  for (const label of ['阅读', '听书', '播客', '音乐', '设置']) {
    await nav.getByRole('button', { name: label }).click();
    await page.waitForTimeout(150);
    const metrics = await page.evaluate(() => {
      const main = document.getElementById('main-content');
      const rect = main?.getBoundingClientRect();
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        mainRight: rect ? Math.round(rect.right) : 0,
      };
    });
    expect(metrics.scrollWidth, `desktop horizontal overflow on ${label}`).toBeLessThanOrEqual(
      metrics.innerWidth + 1
    );
    expect(metrics.mainRight, `main right edge clipped on ${label}`).toBeLessThanOrEqual(
      metrics.innerWidth + 1
    );
  }

  // Verify BOTH Podcasts import CTAs are fully inside the 1220px viewport.
  // Same accessible name by design (29eb681): persistent header action plus
  // empty-state onboarding CTA (only rendered when there are zero shows).
  await nav.getByRole('button', { name: '播客' }).click();
  const importBtns = page.getByRole('button', { name: '导入播客源' });
  await expect(importBtns).toHaveCount(2);
  const headerImportBtn = page
    .locator('#main-content header.echo-page-header')
    .getByRole('button', { name: '导入播客源' });
  const emptyStateImportBtn = page
    .locator('#main-content .echo-empty-state')
    .getByRole('button', { name: '导入播客源' });
  await expect(headerImportBtn).toHaveCount(1);
  await expect(emptyStateImportBtn).toHaveCount(1);
  await expect(headerImportBtn).toBeVisible({ timeout: 5_000 });
  await expect(emptyStateImportBtn).toBeVisible({ timeout: 5_000 });
  for (const btn of [headerImportBtn, emptyStateImportBtn]) {
    const box = await btn.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(1220);
  }

  // Verify Music Hot Charts section and MiniPlayer scrim render cleanly without overflow
  await nav.getByRole('button', { name: '音乐' }).click();
  await expect(page.getByRole('heading', { name: '热门榜单 · 发现' })).toBeVisible({
    timeout: 5_000,
  });
  await expect(page.locator('.echo-mini-scrim')).toBeAttached();
});

test('keeps mobile 375x812 and 390x844 viewports free of horizontal overflow with all 5 bottom nav tabs visible', async ({
  page,
}) => {
  for (const vp of [
    { width: 375, height: 812 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    await page.goto('/');

    const mobileNav = page.locator('nav.fixed.bottom-0');
    await expect(mobileNav).toBeVisible({ timeout: 10_000 });

    for (const label of ['阅读', '听书', '播客', '音乐', '设置']) {
      const tabBtn = mobileNav.getByRole('button', { name: label });
      await expect(tabBtn).toBeVisible();
      const box = await tabBtn.boundingBox();
      expect(box, `mobile nav tab ${label} bounding box at ${vp.width}px`).not.toBeNull();
      expect(
        (box?.x ?? 0) + (box?.width ?? 0),
        `mobile nav tab ${label} clipped at ${vp.width}px`
      ).toBeLessThanOrEqual(vp.width + 1);

      await tabBtn.click();
      await page.waitForTimeout(150);

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth,
        `mobile horizontal overflow on ${label} at ${vp.width}px`
      ).toBeLessThanOrEqual(overflow.clientWidth + 1);
    }
  }
});
