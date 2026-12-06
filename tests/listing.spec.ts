import { expect, test } from '@playwright/test';
import { categoryTitle, featuredProducts, homepageSections, productsInCategory, publishedProducts, sampleCategory, sampleProduct } from './published-content';

const sectionTitle = (type: string) => homepageSections.find((section) => section.type === type)?.title;
const firstProduct = featuredProducts[0];

test('generated product listing shows the branded sections and representative products', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Thảo Nguyên/);
  for (const section of homepageSections) await expect(page.getByRole('heading', { name: section.title, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sản phẩm', exact: true })).toHaveAttribute('href', '/products/');
  if (sectionTitle('featured')) await expect(page.locator('#products').getByRole('heading', { name: firstProduct.title, exact: true })).toBeVisible();
  for (const image of await page.getByRole('img').all()) {
    const source = await image.getAttribute('src');
    expect(source).toBeTruthy();
    const response = await page.request.get(new URL(source!, page.url()).toString());
    expect(response.ok(), `image should load: ${source}`).toBeTruthy();
  }
  const internalDestinations = await page.locator('a[href^="#"]').evaluateAll((links) =>
    links.map((link) => (link as HTMLAnchorElement).hash.slice(1)),
  );
  for (const id of internalDestinations) await expect(page.locator(`#${id}`)).toHaveCount(1);
});

test('mobile navigation is keyboard operable and exposes its expanded state', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: /menu/i });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible();
  await page.getByRole('link', { name: 'Sản phẩm', exact: true }).click();
  await expect(page).toHaveURL(/\/products\/$/);
});

test('catalog cards lead to generated all-products, category, and product pages', async ({ page }) => {
  await page.goto('/');

  const categoryPath = `/products/categories/${sampleCategory.slug}/`;
  const productPath = `/products/${sampleProduct.slug}/`;
  if (sectionTitle('categories')) {
    const categoryLink = page.locator(`[data-page-section="categories"] a[href="${categoryPath}"]`);
    await expect(categoryLink).toBeVisible();
    await categoryLink.click();
  } else {
    await page.goto(categoryPath);
  }
  await expect(page).toHaveURL(new RegExp(`${categoryPath}$`));
  await expect(page.getByRole('heading', { level: 1, name: sampleCategory.title, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: sampleProduct.title, exact: true })).toBeVisible();
  await page.locator(`.v2-card__link[href="${productPath}"]`).click();
  await expect(page).toHaveURL(new RegExp(`${productPath}$`));
  await expect(page.getByRole('heading', { level: 1, name: sampleProduct.title, exact: true })).toBeVisible();

  await page.goto('/products/');
  await expect(page.getByRole('heading', { name: 'Tất cả sản phẩm' })).toBeVisible();
  const productLinks = await page.locator('#catalogGrid .v2-card__link').evaluateAll((links) =>
    links.map((link) => (link as HTMLAnchorElement).getAttribute('href')),
  );
  expect(productLinks).toHaveLength(publishedProducts.length);
  for (const href of productLinks) {
    expect(href).toMatch(/^\/products\/[a-z0-9-]+\/$/);
    const response = await page.request.get(new URL(href!, page.url()).toString());
    expect(response.status(), `product page should exist: ${href}`).toBe(200);
  }
});

test('each product detail page offers contact and working related product links', async ({ page }) => {
  await page.goto('/products/');
  const productHrefs = await page.locator('#catalogGrid .v2-card__link').evaluateAll((links) =>
    links.map((link) => (link as HTMLAnchorElement).getAttribute('href')!),
  );

  for (const href of productHrefs) {
    await page.goto(href);
    await expect(page.locator('.product-detail-v2__image')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.product-detail-v2__summary a[href^="tel:"]')).toBeVisible();

    const relatedLinks = page.locator('.related-products-v2 .v2-card__link');
    for (const relatedLink of await relatedLinks.all()) {
      const relatedHref = await relatedLink.getAttribute('href');
      expect(relatedHref).toMatch(/^\/products\/[a-z0-9-]+\/$/);
      expect(relatedHref).not.toBe(href);
      const relatedUrl = new URL(relatedHref!, page.url()).toString();
      await relatedLink.click();
      await expect(page).toHaveURL(relatedUrl);
      await expect(page.locator('.product-detail-v2__summary a[href^="tel:"]')).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(new URL(href, page.url()).toString());
    }
  }
});

for (const viewport of [
  { name: 'desktop', width: 1280, height: 900, columns: 3 },
  { name: 'tablet', width: 800, height: 1024, columns: 2 },
  { name: 'phone', width: 390, height: 844, columns: 1 },
]) {
  test(`catalog routes remain usable at ${viewport.name} width`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/');
    if (sectionTitle('featured')) {
      await expect(page.locator('#products .v2-card')).toHaveCount(featuredProducts.length);
      const columns = await page.locator('#products .v2-grid').evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length);
      expect(columns).toBe(viewport.columns);
    }
    const contact = homepageSections.find((section) => section.type === 'contact');
    if (contact?.body) await expect(page.locator('#contact')).toContainText(contact.body.split('\n').at(-1)!.trim());
    const pageWidth = await page.locator('body').evaluate((el) => el.scrollWidth);
    expect(pageWidth).toBeLessThanOrEqual(viewport.width);

    await page.goto(`/products/categories/${sampleCategory.slug}/`);
    await expect(page.getByRole('heading', { level: 1, name: sampleCategory.title, exact: true })).toBeVisible();
    await expect(page.locator('.v2-grid .v2-card')).toHaveCount(productsInCategory(sampleCategory.slug).length);
    const categoryColumns = await page.locator('.v2-grid').evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length);
    expect(categoryColumns).toBe(viewport.columns);
    await page.locator('.v2-card__link').first().click();
    await expect(page.getByRole('heading', { level: 1, name: sampleProduct.title, exact: true })).toBeVisible();
    await expect(page.locator('.product-detail-v2__category')).toHaveText(categoryTitle(sampleProduct.category));
    await expect(page.locator('.product-detail-v2__image')).toBeVisible();
    await expect(page.locator('.product-detail-v2__summary a[href^="tel:"]')).toBeVisible();
    const imageBox = await page.locator('.product-detail-v2__image').boundingBox();
    const contentBox = await page.locator('.product-detail-v2__summary').boundingBox();
    expect(imageBox).toBeTruthy();
    expect(contentBox).toBeTruthy();
    if (viewport.width === 390) expect(imageBox!.y).toBeLessThan(contentBox!.y);
    const detailPageWidth = await page.locator('body').evaluate((el) => el.scrollWidth);
    expect(detailPageWidth).toBeLessThanOrEqual(viewport.width);
  });
}

test('product detail pages never render empty optional sections', async ({ page }) => {
  for (const product of publishedProducts) {
    await page.goto(`/products/${product.slug}/`);
    for (const panel of await page.locator('.product-tabs__panel').all()) {
      const text = (await panel.evaluate((el) => (el as HTMLElement).textContent || '')).trim();
      const heading = (await panel.locator('.product-tabs__heading').evaluate((el) => el.textContent || '')).trim();
      expect(text.replace(heading, '').trim().length, `"${product.slug}" shows a tab without content`).toBeGreaterThan(0);
    }
    const override = (product as { related?: string[] }).related;
    for (const related of await page.locator('.related-products-v2 .v2-card__link').all()) {
      const slug = (await related.getAttribute('href'))!.split('/').at(-2)!;
      if (override?.length) expect(override, 'related products follow the override list').toContain(slug);
      else expect(publishedProducts.find((item) => item.slug === slug)?.category, 'related products share the category').toBe(product.category);
    }
  }
});
