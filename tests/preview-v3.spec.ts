import { expect, test } from '@playwright/test';

// v3 story-design preview: reachable for review, hidden from search, self-contained.
for (const route of ['/preview/v3/', '/preview/v3/chuyen-di/']) {
  test(`${route} renders, is noindex and loads only from the site`, async ({ page, baseURL }) => {
    const external: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (['http:', 'https:'].includes(url.protocol) && url.origin !== new URL(baseURL!).origin) external.push(request.url());
    });
    const failed: string[] = [];
    page.on('response', (response) => { if (response.status() >= 400) failed.push(response.url()); });
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    expect(external).toEqual([]);
    expect(failed).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });
}

test('the main navigation does not link to the preview', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('a[href^="/preview"]')).toHaveCount(0);
});
