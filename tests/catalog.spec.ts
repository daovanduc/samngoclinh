import { expect, test } from '@playwright/test';
import { bestsellerProducts, productsInCategory, publishedCategories, publishedProducts } from './published-content';

// v2 listing and category pages (#30).

const order = (selector: string) => (cards: Element[]) => cards.map((card) => (card as HTMLElement).dataset.product);

test('tabs list all categories and link to their pages with the current tab marked', async ({ page }) => {
  await page.goto('/products/');
  const tabs = page.getByRole('navigation', { name: 'Danh mục sản phẩm' }).getByRole('link');
  await expect(tabs).toHaveCount(publishedCategories.length + 1);
  await expect(tabs.first()).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Set quà biếu', exact: true }).first()).toBeAttached();
  const category = publishedCategories.find((item) => productsInCategory(item.slug).length > 1) ?? publishedCategories[0];
  await tabs.filter({ hasText: category.title }).click();
  await expect(page).toHaveURL(new RegExp(`/products/categories/${category.slug}/$`));
  await expect(page.getByRole('heading', { level: 1, name: category.title })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Danh mục sản phẩm' }).getByRole('link', { name: category.title, exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('navigation', { name: 'Đường dẫn' })).toContainText('Sản phẩm');
  await expect(page.locator('#catalogGrid .v2-card')).toHaveCount(productsInCategory(category.slug).length);
});

test('sorting by featured, newest and name reorders cards and is kept in the URL', async ({ page }) => {
  await page.goto('/products/');
  const grid = page.locator('#catalogGrid .v2-card');
  const featured = publishedProducts.map((product) => product.slug);
  const newest = [...publishedProducts].sort((a, b) => b.date.localeCompare(a.date) || a.order - b.order).map((product) => product.slug);
  await expect(page.getByLabel('Sắp xếp theo:')).toHaveValue('newest');
  expect(await grid.evaluateAll(order(''))).toEqual(newest);

  await page.getByLabel('Sắp xếp theo:').selectOption('featured');
  await expect(page).toHaveURL(/\?sort=featured$/);
  await expect.poll(() => grid.evaluateAll(order(''))).toEqual(featured);

  await page.getByLabel('Sắp xếp theo:').selectOption('name');
  const collator = new Intl.Collator('vi', { sensitivity: 'base' });
  const byName = [...publishedProducts].sort((a, b) => collator.compare(a.title, b.title)).map((product) => product.slug);
  await expect.poll(() => grid.evaluateAll(order(''))).toEqual(byName);

  await page.goto('/products/?sort=featured');
  await expect(page.getByLabel('Sắp xếp theo:')).toHaveValue('featured');
  expect(await grid.evaluateAll(order(''))).toEqual(featured);

  await page.getByLabel('Sắp xếp theo:').selectOption('newest');
  await expect(page).toHaveURL(/\/products\/$/);
});

test('best sellers show owner-picked products with the Bán chạy badge', async ({ page }) => {
  test.skip(bestsellerProducts.length === 0, 'no best sellers configured');
  await page.goto('/products/');
  const section = page.locator('#bestsellers');
  await expect(section.getByRole('heading', { level: 2 })).toBeVisible();
  const cards = section.locator('.v2-card');
  await expect(cards).toHaveCount(bestsellerProducts.length);
  for (const [index, product] of bestsellerProducts.entries()) {
    await expect(cards.nth(index)).toHaveAttribute('data-product', product.slug);
    await expect(cards.nth(index).locator('.v2-card__badge')).toHaveText('Bán chạy');
  }
});

test('without JavaScript the listing shows the default newest-first order', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/products/?sort=name');
  const newest = [...publishedProducts].sort((a, b) => b.date.localeCompare(a.date) || a.order - b.order).map((product) => product.slug);
  expect(await page.locator('#catalogGrid .v2-card').evaluateAll(order(''))).toEqual(newest);
  await context.close();
});
