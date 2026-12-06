import { expect, test } from '@playwright/test';

// #47: the public site makes no requests to third-party font or CMS hosts.

test('pages load only from the site itself', async ({ page, baseURL }) => {
  const external: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['http:', 'https:'].includes(url.protocol)) return;
    if (url.origin !== new URL(baseURL!).origin) external.push(request.url());
  });
  for (const route of ['/', '/products/', '/nhat-ky/', '/gioi-thieu/']) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
  }
  expect(external).toEqual([]);
  expect(await page.evaluate(() => document.fonts.check('16px Montserrat'))).toBeTruthy();
});

test('Decap CMS is no longer published', async ({ request }) => {
  expect((await request.get('/admin/config.yml')).status()).toBe(404);
});
