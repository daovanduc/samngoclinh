import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Giới thiệu page (#33).

const sections = (JSON.parse(readFileSync(join(process.cwd(), 'src', 'data', 'pages', 'about.json'), 'utf8')).sections as { type: string; title: string; side?: string }[])
  .filter((section) => ['hero', 'image_text', 'text'].includes(section.type));

test('Giới thiệu renders its sections in content order with an active nav link', async ({ page }) => {
  await page.goto('/gioi-thieu/');
  const rendered = page.locator('[data-page-section]');
  await expect(rendered).toHaveCount(sections.length);
  for (const [index, section] of sections.entries()) {
    const element = rendered.nth(index);
    await expect(element).toHaveAttribute('data-page-section', section.type);
    await expect(element.getByRole('heading', { name: section.title })).toBeVisible();
    if (section.side === 'left') await expect(element).toHaveClass(/is-image-left/);
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Giới thiệu', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('navigation', { name: 'Đường dẫn' }).locator('[aria-current="page"]')).toHaveText('Giới thiệu');
});

test('Giới thiệu fits phones without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gioi-thieu/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
