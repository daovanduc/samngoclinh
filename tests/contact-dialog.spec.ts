import { expect, test } from '@playwright/test';
import { publishedProducts, sampleProduct } from './published-content';

// v2 product card + LIÊN HỆ dialog (#28).

test('card image and name link to the product; LIÊN HỆ is a separate button', async ({ page }) => {
  await page.goto('/products/');
  const card = page.locator('#catalogGrid .v2-card').first();
  const slug = await card.getAttribute('data-product');
  await expect(card.locator('.v2-card__media')).toHaveAttribute('href', `/products/${slug}/`);
  await expect(card.locator('.v2-card__link')).toHaveAttribute('href', `/products/${slug}/`);
  const cta = card.getByRole('button', { name: /^Liên hệ/ });
  await expect(cta).toBeVisible();
  expect(await cta.evaluate((el) => el.closest('.v2-card__link, .v2-card__media'))).toBeNull();
  await card.locator('.v2-card__link').click();
  await expect(page).toHaveURL(new RegExp(`/products/${slug}/$`));
});

test('LIÊN HỆ opens the dialog for that product, Esc closes it and focus returns', async ({ page }) => {
  await page.goto('/products/');
  const product = publishedProducts[0];
  const card = page.locator(`#catalogGrid .v2-card[data-product="${product.slug}"]`);
  const cta = card.getByRole('button', { name: /^Liên hệ/ });
  await cta.click();
  const dialog = page.getByRole('dialog', { name: 'Liên hệ tư vấn' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(product.title);
  await expect(dialog.getByRole('link', { name: /Gọi hotline/ })).toHaveAttribute('href', /^tel:\+84/);
  await expect(dialog.getByRole('link', { name: 'Chat Zalo' })).toHaveAttribute('href', /^https:\/\/zalo\.me\//);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(cta).toBeFocused();
  await expect(page).toHaveURL(/\/products\/$/);

  await cta.click();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(dialog).toBeHidden();
});

test('without JavaScript LIÊN HỆ falls back to the contact section', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`/products/categories/${sampleProduct.category}/`);
  await page.locator('.v2-card').getByRole('button', { name: /^Liên hệ/ }).first().click();
  await expect(page).toHaveURL(/#contact$/);
  await context.close();
});
