import { expect, test } from '@playwright/test';
import { publishedProducts } from './published-content';

// v2 product detail (#31).

const rich = publishedProducts.find((product) => (product.benefits?.length ?? 0) > 0) ?? publishedProducts[0];
const withOverride = publishedProducts.find((product) => product.related?.length);
const withoutOverride = publishedProducts.find((product) => !product.related?.length && publishedProducts.filter((item) => item.category === product.category).length > 1);
const disclaimer = 'Sản phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh.';

test('information tabs are keyboard operable and show one panel at a time', async ({ page }) => {
  await page.goto(`/products/${rich.slug}/`);
  const tabs = page.getByRole('tablist', { name: 'Thông tin sản phẩm' }).getByRole('tab');
  const count = await tabs.count();
  test.skip(count < 2, 'needs at least two information tabs');
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toHaveCount(1);
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toHaveCount(1);
  await page.keyboard.press('End');
  await expect(tabs.nth(count - 1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await tabs.filter({ hasText: 'Công dụng' }).click();
  await expect(page.getByRole('tabpanel')).toContainText(rich.benefits?.[0] ?? '');
});

test('without JavaScript every information section is readable', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`/products/${rich.slug}/`);
  await expect(page.getByRole('tablist')).toBeHidden();
  for (const panel of await page.locator('.product-tabs__panel').all()) await expect(panel).toBeVisible();
  await context.close();
});

test('every product page shows the fixed disclaimer and a gold LIÊN HỆ that names the product', async ({ page }) => {
  for (const product of publishedProducts) {
    await page.goto(`/products/${product.slug}/`);
    await expect(page.locator('.product-disclaimer')).toContainText(disclaimer);
  }
  await page.goto(`/products/${rich.slug}/`);
  await page.locator('.product-detail-v2__cta').click();
  await expect(page.getByRole('dialog', { name: 'Liên hệ tư vấn' })).toContainText(rich.title);
  await expect(page.getByRole('navigation', { name: 'Đường dẫn' }).locator('[aria-current="page"]')).toHaveText(rich.title);
});

test('related products use the override list or fall back to the same category', async ({ page }) => {
  if (withOverride) {
    await page.goto(`/products/${withOverride.slug}/`);
    const slugs = await page.locator('.related-products-v2 .v2-card').evaluateAll((cards) => cards.map((card) => (card as HTMLElement).dataset.product));
    expect(slugs).toEqual(withOverride.related!.filter((slug) => publishedProducts.some((product) => product.slug === slug)));
  }
  if (withoutOverride) {
    await page.goto(`/products/${withoutOverride.slug}/`);
    const expected = publishedProducts.filter((product) => product.category === withoutOverride.category && product.slug !== withoutOverride.slug).slice(0, 3).map((product) => product.slug);
    const slugs = await page.locator('.related-products-v2 .v2-card').evaluateAll((cards) => cards.map((card) => (card as HTMLElement).dataset.product));
    expect(slugs).toEqual(expected);
  }
});

test('product detail shows the category tabs and the lifestyle photo when set', async ({ page }) => {
  const withScene = publishedProducts.find((product) => (product as { scene_image?: string }).scene_image);
  test.skip(!withScene, 'no product with a scene image');
  await page.goto(`/products/${withScene!.slug}/`);
  await expect(page.getByRole('navigation', { name: 'Danh mục sản phẩm' }).locator('[aria-current="page"]')).toBeAttached();
  await expect(page.locator('.product-detail-v2__image')).toHaveAttribute('src', (withScene as { scene_image?: string }).scene_image!);
});

test('detail stacks image first on phones and sits side by side on desktop', async ({ page }) => {
  for (const [width, stacked] of [[1280, false], [390, true]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/products/${rich.slug}/`);
    const image = (await page.locator('.product-detail-v2__image').boundingBox())!;
    const summary = (await page.locator('.product-detail-v2__summary').boundingBox())!;
    if (stacked) expect(image.y + image.height).toBeLessThanOrEqual(summary.y + 1);
    else expect(summary.x).toBeGreaterThan(image.x + image.width - 1);
  }
});
