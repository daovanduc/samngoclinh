import { expect, test } from '@playwright/test';
import { featuredProducts, homepageSections, publishedCategories } from './published-content';

// v2 landing homepage (#29).

const hero = homepageSections.find((section) => section.type === 'hero') as { title: string; slides?: { image: string; alt: string }[] } | undefined;
const quick = homepageSections.find((section) => section.type === 'categories') as { categories?: string[] } | undefined;

test('homepage is the landing page, not the full catalog', async ({ page }) => {
  await page.goto('/');
  if (hero) await expect(page.getByRole('heading', { level: 1, name: hero.title })).toBeVisible();
  await expect(page.locator('#products .v2-card')).toHaveCount(featuredProducts.length);
  for (const [index, product] of featuredProducts.entries()) {
    await expect(page.locator('#products .v2-card').nth(index)).toHaveAttribute('data-product', product.slug);
  }
  await expect(page.locator('#products').getByRole('link', { name: 'Xem tất cả sản phẩm' })).toHaveAttribute('href', '/products/');
  const slugs = quick?.categories?.length ? quick.categories : publishedCategories.slice(0, 3).map((category) => category.slug);
  const quickLinks = page.locator('[data-page-section="categories"] .quick-card a');
  await expect(quickLinks).toHaveCount(slugs.length);
  for (const [index, slug] of slugs.entries()) await expect(quickLinks.nth(index)).toHaveAttribute('href', `/products/categories/${slug}/`);
});

test('hero carousel controls switch slides and expose the current slide', async ({ page }) => {
  test.skip(!hero?.slides || hero.slides.length < 2, 'needs at least two slides');
  await page.goto('/');
  const slides = page.locator('.home-hero__slide');
  await expect(slides.nth(0)).toHaveClass(/is-active/);
  await page.getByRole('button', { name: 'Ảnh sau' }).click();
  await expect(slides.nth(1)).toHaveClass(/is-active/);
  await expect(slides.nth(0)).toHaveAttribute('aria-hidden', 'true');
  await expect(page.getByRole('button', { name: 'Ảnh 2' })).toHaveAttribute('aria-current', 'true');
  await page.getByRole('button', { name: 'Ảnh trước' }).click();
  await expect(slides.nth(0)).toHaveClass(/is-active/);
  await page.getByRole('button', { name: `Ảnh ${hero!.slides!.length}` }).click();
  await expect(slides.nth(hero!.slides!.length - 1)).toHaveClass(/is-active/);
});

test('featured product LIÊN HỆ opens the contact dialog on the homepage', async ({ page }) => {
  await page.goto('/');
  await page.locator('#products .v2-card').first().getByRole('button', { name: /^Liên hệ/ }).click();
  await expect(page.getByRole('dialog', { name: 'Liên hệ tư vấn' })).toContainText(featuredProducts[0].title);
});
