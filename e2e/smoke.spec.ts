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
    page.getByPlaceholder('粘贴 OPDS 电子书库、开放 JSON 书单或网页文章链接...')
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
