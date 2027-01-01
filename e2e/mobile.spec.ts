import { expect, test, type Page } from '@playwright/test';

const ONBOARDING_KEY = 'echoshelf_onboarding_done_v2';

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript((key) => {
    localStorage.setItem(key, '1');
  }, ONBOARDING_KEY);
});

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${contextLabel}: horizontal overflow detected (${metrics.scrollWidth}px > ${metrics.clientWidth}px)`
  ).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

test('navigates all 5 pillars on 390x844 mobile portrait with zero horizontal overflow', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/');

  const mobileNav = page.locator('nav[aria-label="移动端底部导航"]');
  await expect(mobileNav).toBeVisible();
  await expect(page.locator('aside[aria-label="主导航侧栏"]')).toBeHidden();

  const navBox = await mobileNav.boundingBox();
  expect(navBox).not.toBeNull();
  expect(navBox!.width).toBeLessThanOrEqual(391);
  expect(navBox!.y + navBox!.height).toBeLessThanOrEqual(845);

  await assertNoHorizontalOverflow(page, 'mobile shelf');

  for (const pillarName of ['听书', '播客', '音乐', '设置', '阅读'] as const) {
    await mobileNav.getByRole('button', { name: pillarName, exact: true }).click();
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page, `mobile pillar ${pillarName}`);
  }

  expect(pageErrors).toEqual([]);
});

test('opens book reader and switches night theme on 390x844 mobile portrait cleanly', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/');
  const mobileNav = page.locator('nav[aria-label="移动端底部导航"]');
  await expect(mobileNav).toBeVisible();

  const guideBtn = page.getByRole('button', { name: '高性价比人生指南', exact: true });
  await expect(guideBtn).toBeVisible({ timeout: 10_000 });
  await guideBtn.click();

  const dialog = page.locator('[role="dialog"]');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await assertNoHorizontalOverflow(page, 'mobile reader modal');

  const dialogOverflow = await dialog.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  }));
  expect(
    dialogOverflow.scrollWidth,
    `mobile reader dialog overflow (${dialogOverflow.scrollWidth}px > ${dialogOverflow.clientWidth}px)`
  ).toBeLessThanOrEqual(dialogOverflow.clientWidth + 1);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden({ timeout: 5_000 });

  await mobileNav.getByRole('button', { name: '设置', exact: true }).click();
  const themeGroup = page.locator('[role="group"][aria-label="外观主题"]');
  await expect(themeGroup).toBeVisible();
  await themeGroup.getByRole('button', { name: /夜读/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'vinyl');
  await assertNoHorizontalOverflow(page, 'mobile settings vinyl');

  expect(pageErrors).toEqual([]);
});

test('has zero horizontal overflow across all 6 core views on 375x812 iPhone viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/');
  const mobileNav = page.locator('nav[aria-label="移动端底部导航"]');
  await expect(mobileNav).toBeVisible({ timeout: 10_000 });

  // 1. 书架 (Reading / Bookshelf)
  await assertNoHorizontalOverflow(page, '375px 书架');

  // 2. 听书 (Audiobooks)
  await mobileNav.getByRole('button', { name: '听书', exact: true }).click();
  await page.waitForTimeout(200);
  await assertNoHorizontalOverflow(page, '375px 听书');

  // 3. 播客 (Podcasts)
  await mobileNav.getByRole('button', { name: '播客', exact: true }).click();
  await page.waitForTimeout(200);
  await assertNoHorizontalOverflow(page, '375px 播客');

  // 4. 音乐 (Music)
  await mobileNav.getByRole('button', { name: '音乐', exact: true }).click();
  await page.waitForTimeout(200);
  await assertNoHorizontalOverflow(page, '375px 音乐');

  // 5. 设置 (Settings)
  await mobileNav.getByRole('button', { name: '设置', exact: true }).click();
  await page.waitForTimeout(200);
  await assertNoHorizontalOverflow(page, '375px 设置');

  // 6. 听读统计 (Stats sub-tab under Settings)
  const subNav = page.locator('nav[aria-label="板块内导航"]');
  await subNav.getByRole('button', { name: '听读统计' }).click();
  await page.waitForTimeout(250);
  await assertNoHorizontalOverflow(page, '375px 听读统计');

  expect(pageErrors).toEqual([]);
});

test('verifies iOS 390x844 polish: full-width shelf search >=300px, hidden shortcuts tab, and centered scrubber thumb (<=1px drift)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/');
  const mobileNav = page.locator('nav[aria-label="移动端底部导航"]');
  await expect(mobileNav).toBeVisible({ timeout: 10_000 });

  // 1. Reading Bookshelf: zero overflow & full-width search bar >= 300px
  await assertNoHorizontalOverflow(page, '390px 书架');
  const shelfSearchInput = page.locator('input[aria-label="搜索书架书籍"]');
  await expect(shelfSearchInput).toBeVisible();
  const searchBox = await shelfSearchInput.evaluate((el) => {
    const wrap = el.closest('.echo-input-wrap') ?? el;
    return wrap.getBoundingClientRect().width;
  });
  expect(searchBox, `shelf search bar width (${searchBox}px) should be >= 300px`).toBeGreaterThanOrEqual(300);

  // 2. Audiobooks: zero overflow
  await mobileNav.getByRole('button', { name: '听书', exact: true }).click();
  await page.waitForTimeout(200);
  await assertNoHorizontalOverflow(page, '390px 听书空间');

  // 3. Podcasts: zero overflow
  await mobileNav.getByRole('button', { name: '播客', exact: true }).click();
  await page.waitForTimeout(200);
  await assertNoHorizontalOverflow(page, '390px 播客');

  // 4. Settings: zero overflow & desktop-only shortcuts tab hidden on mobile
  await mobileNav.getByRole('button', { name: '设置', exact: true }).click();
  await page.waitForTimeout(200);
  await assertNoHorizontalOverflow(page, '390px 设置');
  await expect(page.getByRole('button', { name: '快捷键设置' })).toBeHidden();

  // 5. Full-screen player: start listening to a seed book on Bookshelf and open full-screen modal
  await mobileNav.getByRole('button', { name: '阅读', exact: true }).click();
  await page.waitForTimeout(200);
  const listenBtn = page.getByRole('button', { name: /播放 高性价比人生指南/ }).first();
  await expect(listenBtn).toBeVisible({ timeout: 5_000 });
  await listenBtn.click();
  await page.waitForTimeout(250);

  const expandBtn = page.getByRole('button', { name: '点击放大播放器' }).first();
  if (await expandBtn.isVisible().catch(() => false)) {
    await expandBtn.click();
    await page.waitForTimeout(300);
  }
  await assertNoHorizontalOverflow(page, '390px 全屏播放器');

  const scrubberTrack = page.locator('[data-echo-scrubber-track="true"]').first();
  const scrubberThumb = page.locator('[data-echo-scrubber-thumb="true"]').first();
  await expect(scrubberTrack).toBeVisible({ timeout: 5_000 });
  await expect(scrubberThumb).toBeVisible({ timeout: 5_000 });

  const alignment = await page.evaluate(() => {
    const track = document.querySelector('[data-echo-scrubber-track="true"]');
    const thumb = document.querySelector('[data-echo-scrubber-thumb="true"]');
    if (!track || !thumb) return null;
    const tr = track.getBoundingClientRect();
    const th = thumb.getBoundingClientRect();
    const trackCenterY = tr.top + tr.height / 2;
    const thumbCenterY = th.top + th.height / 2;
    return {
      trackCenterY,
      thumbCenterY,
      deltaY: Math.abs(trackCenterY - thumbCenterY),
    };
  });
  expect(alignment, 'scrubber alignment metrics should be measurable').not.toBeNull();
  expect(
    alignment!.deltaY,
    `scrubber thumb center vertical drift (${alignment!.deltaY}px) should be <= 1px`
  ).toBeLessThanOrEqual(1);

  // 6. Verify scrubbing across 5% tick thresholds invokes selection haptic feedback
  const vibrateCalls = await page.evaluate(() => {
    const calls: unknown[] = [];
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      writable: true,
      value: (pattern: unknown) => {
        calls.push(pattern);
        return true;
      },
    });
    (window as unknown as { __hapticCalls?: unknown[] }).__hapticCalls = calls;
    return calls.length;
  });
  expect(vibrateCalls).toBe(0);

  const rangeInput = page.locator('[data-echo-scrubber="true"] input[type="range"]').first();
  const maxAttr = Number((await rangeInput.getAttribute('max')) || '100');
  const firstStep = String(Math.max(1, Math.round(maxAttr * 0.25)));
  const secondStep = String(Math.max(2, Math.round(maxAttr * 0.75)));
  await rangeInput.dispatchEvent('pointerdown');
  await rangeInput.fill(firstStep);
  await page.waitForTimeout(40);
  await rangeInput.fill(secondStep);
  await page.waitForTimeout(40);
  const hapticCount = await page.evaluate(
    () => ((window as unknown as { __hapticCalls?: unknown[] }).__hapticCalls ?? []).length
  );
  expect(hapticCount, 'scrubber tick crossing should trigger selection haptic').toBeGreaterThanOrEqual(1);

  // Collapse player back to Bookshelf via mobile top-left chevron and verify Tap-to-Top on active bottom tab
  const collapseBtn = page.getByRole('button', { name: '收起全屏' }).first();
  if (await collapseBtn.isVisible().catch(() => false)) {
    await collapseBtn.click();
  } else {
    await page.keyboard.press('Escape');
  }
  await page.waitForTimeout(250);
  await mobileNav.getByRole('button', { name: '阅读', exact: true }).click();
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    document.body.style.minHeight = '2400px';
    window.scrollTo(0, 480);
  });
  const scrolledBefore = await page.evaluate(() => window.scrollY);
  expect(scrolledBefore).toBeGreaterThan(200);
  await mobileNav.getByRole('button', { name: '阅读', exact: true }).click();
  await page.waitForTimeout(550);
  const scrolledAfter = await page.evaluate(() => window.scrollY);
  expect(scrolledAfter, 'tapping active bottom tab should scroll back to top').toBeLessThan(80);

  expect(pageErrors).toEqual([]);
});
