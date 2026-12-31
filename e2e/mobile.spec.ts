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
