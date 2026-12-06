import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Nhật ký Ngọc Linh articles (#32).

const dataDir = join(process.cwd(), 'src', 'data', 'news');
const withBlocks = JSON.parse(readFileSync(join(dataDir, 'mua-la-sam-ngoc-linh.json'), 'utf8')) as {
  slug: string; title: string; blocks: { type: string; side?: string; heading?: string; alt?: string }[];
};

test('old /news URLs redirect permanently to /nhat-ky', async () => {
  const rules = readFileSync(join(process.cwd(), 'dist', '_redirects'), 'utf8');
  expect(rules).toMatch(/^\/news\/ \/nhat-ky\/ 301$/m);
  expect(rules).toMatch(/^\/news\/\* \/nhat-ky\/:splat 301$/m);
});

test('article renders the banner title and content blocks in authored order', async ({ page }) => {
  await page.goto(`/nhat-ky/${withBlocks.slug}/`);
  await expect(page.getByRole('heading', { level: 1, name: withBlocks.title })).toBeVisible();
  await expect(page.locator('.diary-article__banner img')).toBeVisible();
  const types = await page.locator('[data-block]').evaluateAll((blocks) => blocks.map((block) => (block as HTMLElement).dataset.block));
  expect(types).toEqual(withBlocks.blocks.map((block) => block.type));
  for (const [index, block] of withBlocks.blocks.entries()) {
    const element = page.locator('[data-block]').nth(index);
    if (block.heading) await expect(element.getByRole('heading', { level: 2, name: block.heading })).toBeVisible();
    if (block.alt) await expect(element.getByRole('img', { name: block.alt })).toBeVisible();
    if (block.side === 'left') await expect(element).toHaveClass(/is-image-left/);
  }
  await expect(page.getByRole('navigation', { name: 'Đường dẫn' })).toContainText('Nhật ký Ngọc Linh');
  await expect(page.getByRole('navigation', { name: 'Đường dẫn' })).not.toContainText('Tin tức');
});

test('image + text blocks stack image first on phones', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/nhat-ky/${withBlocks.slug}/`);
  const block = page.locator('[data-block="image_text"]').first();
  const image = (await block.locator('img').boundingBox())!;
  const copy = (await block.locator('.diary-block__copy').boundingBox())!;
  expect(image.y + image.height).toBeLessThanOrEqual(copy.y + 1);
});

test('the header Nhật ký dropdown and list page link to /nhat-ky articles', async ({ page }) => {
  await page.goto('/nhat-ky/');
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Nhật ký Ngọc Linh', exact: true })).toHaveClass(/is-active/);
  await expect(page.locator('.diary-card').first().locator('h2 a')).toHaveAttribute('href', /^\/nhat-ky\/[a-z0-9-]+\/$/);
  const links = await page.locator('#nav-diary a').evaluateAll((items) => items.map((item) => item.getAttribute('href')));
  for (const href of links) expect(href).toMatch(/^\/nhat-ky\//);
});
