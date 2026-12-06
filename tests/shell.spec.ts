import { expect, test } from '@playwright/test';
import { publishedArticles, publishedCategories } from './published-content';

// v2 site shell (#27): header navigation, dropdowns, mobile menu, footer.

test('desktop header shows the v2 navigation with category and article dropdowns', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/products/');
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  await expect(nav.getByRole('link', { name: 'Giới thiệu', exact: true })).toHaveAttribute('href', '/gioi-thieu/');
  await expect(nav.getByRole('link', { name: 'Sản phẩm', exact: true })).toHaveAttribute('href', '/products/');
  await expect(nav.getByRole('link', { name: 'Nhật ký Ngọc Linh', exact: true })).toHaveAttribute('href', '/nhat-ky/');
  await expect(nav.getByRole('link', { name: 'Liên hệ', exact: true })).toHaveAttribute('href', '#contact');
  await expect(nav.getByText('Tin tức', { exact: true })).toHaveCount(0);
  await expect(nav.getByText('Công thức', { exact: true })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Sản phẩm', exact: true })).toHaveClass(/is-active/);

  const productsToggle = nav.getByRole('button', { name: 'Danh mục sản phẩm' });
  const productsMenu = page.locator('#nav-products');
  await expect(productsToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(productsMenu).toBeHidden();
  await productsToggle.focus();
  await page.keyboard.press('Enter');
  await expect(productsToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(productsMenu).toBeVisible();
  for (const category of publishedCategories) {
    await expect(productsMenu.getByRole('link', { name: category.title, exact: true })).toHaveAttribute('href', `/products/categories/${category.slug}/`);
  }
  await page.keyboard.press('Escape');
  await expect(productsToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(productsToggle).toBeFocused();

  const diaryToggle = nav.getByRole('button', { name: /Nhật ký Ngọc Linh/ });
  await diaryToggle.click();
  const diaryMenu = page.locator('#nav-diary');
  await expect(diaryMenu).toBeVisible();
  const newest = [...publishedArticles].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  for (const article of newest) await expect(diaryMenu.getByRole('link', { name: article.title, exact: true })).toHaveAttribute('href', `/nhat-ky/${article.slug}/`);
  await expect(diaryMenu.getByRole('link', { name: 'Xem tất cả' })).toHaveAttribute('href', '/nhat-ky/');
  await page.mouse.click(5, 600);
  await expect(diaryToggle).toHaveAttribute('aria-expanded', 'false');
});

test('below 992px the menu button opens a panel with accordion dropdowns', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1100 });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Mở menu' });
  const list = page.locator('#siteNavList');
  await expect(list).toBeHidden();
  await toggle.click();
  await expect(page.getByRole('button', { name: 'Đóng menu' })).toHaveAttribute('aria-expanded', 'true');
  await expect(list).toBeVisible();
  const productsToggle = page.getByRole('button', { name: 'Danh mục sản phẩm' });
  await productsToggle.click();
  const firstCategory = page.locator('#nav-products a').nth(1);
  await expect(firstCategory).toBeVisible();
  const box = await firstCategory.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Mở menu' })).toHaveAttribute('aria-expanded', 'false');
  await expect(list).toBeHidden();
});

test('every page shows the store footer and the forest background without horizontal overflow', async ({ page }) => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 820, height: 1100 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    for (const route of ['/', '/products/', '/nhat-ky/', '/gioi-thieu/']) {
      await page.goto(route);
      const footer = page.locator('#contact');
      await expect(footer).toHaveCount(1);
      await expect(footer.getByRole('link', { name: /0961 851 818/ })).toHaveAttribute('href', 'tel:+84961851818');
      await expect(footer.getByRole('img', { name: /Thảo Nguyên/ })).toBeAttached();
      await expect(page.locator('.page-bg img')).toBeAttached();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${route} @${viewport.width}`).toBeLessThanOrEqual(0);
    }
  }
});

test('header stays visible and compacts after scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/products/');
  await page.evaluate(() => window.scrollTo(0, 1200));
  await expect(page.locator('#header')).toHaveClass(/is-scrolled/);
  expect(await page.locator('#header').evaluate((el) => el.getBoundingClientRect().top)).toBe(0);
});
