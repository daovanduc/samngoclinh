import { expect, test } from '@playwright/test';
import { featuredProducts, homepageSections, publishedCategories } from './published-content';

// v2 landing homepage (#29).

const hero = homepageSections.find((section) => section.type === 'hero') as { title: string; slides?: { image: string; alt: string }[] } | undefined;
const quick = homepageSections.find((section) => section.type === 'categories') as { categories?: string[] } | undefined;

test('homepage is the landing page, not the full catalog', async ({ page }) => {
  await page.goto('/');
  if (hero) await expect(page.getByRole('heading', { level: 1, name: hero.title })).toBeVisible();
  await expect(page.locator('#products .mini-card')).toHaveCount(featuredProducts.length);
  for (const [index, product] of featuredProducts.entries()) {
    await expect(page.locator('#products .mini-card').nth(index)).toHaveAttribute('data-product', product.slug);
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

test('featured cards use the compact design card with XEM THÊM to the product page', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('#products .mini-card').first();
  await expect(card.getByRole('heading', { level: 3 })).toHaveCSS('text-transform', 'uppercase');
  await card.getByRole('link', { name: /^Xem thêm/ }).click();
  await expect(page).toHaveURL(new RegExp(`/products/${featuredProducts[0].slug}/$`));
});

test('slides whose banner already has text hide the overlay heading and buttons', async ({ page }) => {
  const textSlide = hero?.slides?.findIndex((slide) => (slide as { has_text?: boolean }).has_text) ?? -1;
  test.skip(textSlide < 1, 'needs a text banner after the first slide');
  await page.goto('/');
  await expect(page.locator('.home-hero__copy')).toBeVisible();
  await page.getByRole('button', { name: `Ảnh ${textSlide + 1}` }).click();
  await expect(page.locator('.home-hero')).toHaveClass(/is-text-slide/);
  await expect(page.locator('.home-hero__copy')).toBeHidden();
  await page.getByRole('button', { name: 'Ảnh 1' }).click();
  await expect(page.locator('.home-hero__copy')).toBeVisible();
});

test('quick category cards show the cut-out icon when a category has one', async ({ page }) => {
  await page.goto('/');
  const images = page.locator('[data-page-section="categories"] .quick-card img');
  const sources = await images.evaluateAll((items) => items.map((item) => item.getAttribute('src')));
  expect(sources.some((src) => src?.includes('/icon-'))).toBeTruthy();
});
