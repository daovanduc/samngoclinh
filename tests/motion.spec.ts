import { expect, test } from '@playwright/test';

// v2 motion layer (#34).

const opacity = (selector: string) => (el: Element) => Number(getComputedStyle(el).opacity);

test('with reduced motion every revealed section is visible on load and nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('html')).not.toHaveClass(/motion/);
  for (const section of await page.locator('[data-reveal]').all()) expect(await section.evaluate(opacity(''))).toBe(1);
  await page.evaluate(() => window.scrollTo(0, 800));
  await page.waitForTimeout(200);
  expect(await page.locator('.page-bg img').evaluate((img) => getComputedStyle(img).transform)).toBe('none');
});

test('with motion, sections reveal once they scroll into view and the background moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/motion/);
  const last = page.locator('[data-reveal]').last();
  await expect(last).not.toHaveClass(/is-visible/);
  await last.scrollIntoViewIfNeeded();
  await expect(last).toHaveClass(/is-visible/);
  await expect.poll(() => last.evaluate(opacity(''))).toBe(1);
  expect(await page.locator('.page-bg img').evaluate((img) => getComputedStyle(img).transform)).not.toBe('none');
  await expect(page.locator('#header')).toHaveClass(/is-scrolled/);
});

test('without JavaScript all content is visible', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, reducedMotion: 'no-preference' });
  const page = await context.newPage();
  for (const route of ['/', '/products/', '/gioi-thieu/']) {
    await page.goto(route);
    for (const section of await page.locator('[data-reveal]').all()) expect(await section.evaluate(opacity(''))).toBe(1);
  }
  await context.close();
});

test('card hover still lifts after the reveal animation finishes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/products/');
  const card = page.locator('#bestsellers .v2-card').first();
  await card.scrollIntoViewIfNeeded();
  await expect(page.locator('#bestsellers')).toHaveClass(/is-visible/);
  await page.waitForTimeout(1500);
  await card.hover();
  await expect.poll(() => card.evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
});

test('the site no longer loads the legacy template stylesheet', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('link[href*="product-storytelling"]')).toHaveCount(0);
});
