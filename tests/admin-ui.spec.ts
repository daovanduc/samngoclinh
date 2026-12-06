// Browser test for the self-hosted admin (#48): sign in, edit through the forms, reorder lists.
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
// @ts-ignore -- plain ESM helper shared with the node:test suite
import { startAdmin } from './admin/helpers.mjs';

let admin: any;
test.beforeAll(async () => { admin = await startAdmin({ CMS_BUILD_COMMAND: 'mkdir -p "$OUT_DIR"' }); });
test.afterAll(async () => { await admin.publisher.idle(); await admin.close(); });

const readJson = async (file: string) => JSON.parse(await readFile(path.join(admin.root, file), 'utf8'));

test('owner signs in, edits a product and reorders list items', async ({ page }) => {
  await page.goto(`${admin.base}/admin/`);
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.getByLabel('Tên đăng nhập').fill('owner');
  await page.getByLabel('Mật khẩu').fill('mat-khau-rat-dai');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible();

  await page.getByRole('navigation', { name: 'Quản trị' }).getByRole('link', { name: 'Sản phẩm', exact: true }).click();
  await page.getByRole('link', { name: 'Hắc kỳ tử' }).first().click();
  await page.getByLabel('Quy cách / tóm tắt trên thẻ').fill('Hũ 150g (sửa trên trình duyệt)');
  const benefits = page.locator('fieldset[data-list="benefits"]');
  await benefits.getByRole('button', { name: /Thêm/ }).click();
  await benefits.locator('.item input').last().fill('Thứ hai');
  await benefits.getByRole('button', { name: /Thêm/ }).click();
  await benefits.locator('.item input').last().fill('Thứ nhất');
  await benefits.locator('.item').last().getByRole('button', { name: 'Lên trên' }).click();
  await page.getByRole('button', { name: 'Lưu' }).click();
  await expect(page.getByText('Đã lưu.')).toBeVisible();

  const saved = await readJson('src/data/products/hac-ky-tu-150g.json');
  expect(saved.summary).toBe('Hũ 150g (sửa trên trình duyệt)');
  expect(saved.benefits).toEqual(['Thứ nhất', 'Thứ hai']);
});

test('owner adds and reorders typed content blocks in a Nhật ký article', async ({ page }) => {
  await page.goto(`${admin.base}/admin/login`);
  await page.getByLabel('Tên đăng nhập').fill('owner');
  await page.getByLabel('Mật khẩu').fill('mat-khau-rat-dai');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.goto(`${admin.base}/admin/c/news/mua-la-sam-ngoc-linh`);
  const before = (await readJson('src/data/news/mua-la-sam-ngoc-linh.json')).blocks.length;
  const blocks = page.locator('fieldset[data-list="blocks"]');
  await blocks.getByRole('button', { name: '+ Nội dung' }).click();
  const added = await blocks.locator(':scope > .items > .item').last().elementHandle();
  await (await added!.$('textarea'))!.fill('Khối mới ở đầu bài');
  for (let i = 0; i < before; i += 1) await (await added!.$('button[data-move="up"]'))!.click();
  await page.getByRole('button', { name: 'Lưu' }).click();
  await expect(page.getByText('Đã lưu.')).toBeVisible();
  const saved = await readJson('src/data/news/mua-la-sam-ngoc-linh.json');
  expect(saved.blocks).toHaveLength(before + 1);
  expect(saved.blocks[0]).toEqual({ type: 'text', body: 'Khối mới ở đầu bài' });
});
