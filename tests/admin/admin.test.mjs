import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, readdir, readlink } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { formPairs, client, startAdmin } from './helpers.mjs';

describe('admin server', () => {
  let admin;
  before(async () => { admin = await startAdmin({ CMS_BUILD_COMMAND: 'mkdir -p "$OUT_DIR" && cp src/data/products/hac-ky-tu-150g.json "$OUT_DIR/"' }); });
  after(async () => { await admin.publisher.idle(); await admin.close(); });

  it('requires sign-in and refuses POSTs from another origin', async () => {
    const browser = client(admin.base);
    assert.equal((await browser.request('/admin/')).headers.get('location'), '/admin/login');
    assert.equal((await browser.request('/admin/login', { method: 'POST', form: { username: 'owner', password: 'mat-khau-rat-dai' }, origin: 'https://evil.example' })).status, 403);
    assert.equal((await browser.request('/admin/login', { method: 'POST', form: { username: 'owner', password: 'mat-khau-rat-dai' }, origin: null })).status, 403);
    assert.equal((await browser.signIn('owner', 'sai-mat-khau')).status, 401);
    const response = await browser.signIn();
    assert.equal(response.status, 303);
    assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
    const dashboard = await browser.request('/admin/');
    assert.equal(dashboard.status, 200);
    assert.match(dashboard.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(await dashboard.text(), /Tổng quan/);
  });

  it('opens every collection list, entry and page editor', async () => {
    const browser = client(admin.base);
    await browser.signIn();
    for (const collection of admin.schema.collections) {
      const list = await (await browser.request(`/admin/c/${collection.name}/`)).text();
      const first = list.match(new RegExp(`href="/admin/c/${collection.name}/([a-z0-9-]+)"`))[1];
      assert.equal((await browser.request(`/admin/c/${collection.name}/${first}`)).status, 200);
      assert.equal((await browser.request(`/admin/c/${collection.name}/new`)).status, 200);
    }
    for (const page of admin.schema.pages) assert.equal((await browser.request(`/admin/p/${page.name}/`)).status, 200);
    assert.equal((await browser.request('/admin/c/products/../../etc')).status, 404);
  });

  it('rejects invalid content with Vietnamese messages and writes nothing', async () => {
    const browser = client(admin.base);
    await browser.signIn();
    const file = path.join(admin.root, 'src/data/products/hac-ky-tu-150g.json');
    const before = await readFile(file, 'utf8');
    const pairs = formPairs(await (await browser.request('/admin/c/products/hac-ky-tu-150g')).text()).map(([key, value]) => [key, key === 'title' ? '' : key === 'category' ? 'khong-ton-tai' : value]);
    const response = await browser.request('/admin/c/products/hac-ky-tu-150g', { method: 'POST', form: pairs });
    assert.equal(response.status, 422);
    const html = await response.text();
    assert.match(html, /chưa nhập “Tên”/);
    assert.match(html, /danh mục “khong-ton-tai” không tồn tại/);
    assert.equal(await readFile(file, 'utf8'), before);
  });

  it('saves an edit, commits it and publishes a new release', async () => {
    const browser = client(admin.base);
    await browser.signIn();
    const pairs = formPairs(await (await browser.request('/admin/c/products/hac-ky-tu-150g')).text()).map(([key, value]) => [key, key === 'summary' ? 'Hũ 150g mới' : value]);
    pairs.push(['benefits.__list', '1'], ['benefits.0', 'Thơm ngon']);
    const response = await browser.request('/admin/c/products/hac-ky-tu-150g', { method: 'POST', form: pairs });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/admin/c/products/hac-ky-tu-150g?saved=1');
    const saved = JSON.parse(await readFile(path.join(admin.root, 'src/data/products/hac-ky-tu-150g.json'), 'utf8'));
    assert.equal(saved.summary, 'Hũ 150g mới');
    assert.deepEqual(saved.benefits, ['Thơm ngon']);
    assert.equal(saved.category, 'san-pham-khac');
    assert.match(execFileSync('git', ['log', '-1', '--format=%s'], { cwd: admin.root, encoding: 'utf8' }), /Sửa sản phẩm: Hắc kỳ tử/);
    await admin.publisher.idle();
    assert.equal(admin.publisher.state.status, 'ok');
    const release = await readlink(path.join(admin.config.releasesDir, 'current'));
    assert.match(await readFile(path.join(admin.config.releasesDir, release, 'hac-ky-tu-150g.json'), 'utf8'), /Hũ 150g mới/);
  });

  it('creates a new entry with a slug from its Vietnamese title and refuses duplicates', async () => {
    const browser = client(admin.base);
    await browser.signIn();
    const form = { title: 'Danh mục Thử nghiệm Đặc biệt', image: '/assets/images/product1.jpg', alt: 'Ảnh', order: '9', archived: '0' };
    const created = await browser.request('/admin/c/categories/new', { method: 'POST', form });
    assert.equal(created.headers.get('location'), '/admin/c/categories/danh-muc-thu-nghiem-dac-biet?saved=1');
    const again = await browser.request('/admin/c/categories/new', { method: 'POST', form });
    assert.equal(again.status, 422);
    assert.match(await again.text(), /đã được dùng/);
  });

  it('archives and restores an entry', async () => {
    const browser = client(admin.base);
    await browser.signIn();
    await browser.request('/admin/c/products/hac-ky-tu-150g/archive', { method: 'POST', form: { archived: '1' } });
    assert.equal(JSON.parse(await readFile(path.join(admin.root, 'src/data/products/hac-ky-tu-150g.json'), 'utf8')).archived, true);
    await browser.request('/admin/c/products/hac-ky-tu-150g/archive', { method: 'POST', form: { archived: '0' } });
    assert.equal(JSON.parse(await readFile(path.join(admin.root, 'src/data/products/hac-ky-tu-150g.json'), 'utf8')).archived, false);
  });

  it('resizes uploaded images into the uploads folder and rejects non-images', async () => {
    const browser = client(admin.base);
    await browser.signIn();
    const big = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#2a6' } }).jpeg().toBuffer();
    const response = await browser.request('/admin/upload', { method: 'POST', body: big, headers: { 'Content-Type': 'image/jpeg', 'X-File-Name': encodeURIComponent('Ảnh Sâm.JPG') } });
    const { path: url } = await response.json();
    assert.match(url, /^\/assets\/images\/uploads\/anh-sam-[0-9a-f]{6}\.jpg$/);
    const meta = await sharp(path.join(admin.root, 'public', url)).metadata();
    assert.equal(meta.width, 2000);
    assert.equal((await browser.request(url.replace('/assets', '/admin/media/assets'))).status, 200);
    assert.equal((await browser.request('/admin/upload', { method: 'POST', body: 'not an image', headers: { 'Content-Type': 'text/plain' } })).status, 415);
    assert.equal((await browser.request('/admin/media/../cms-data/users.json')).status, 404);
  });

  it('downloads a backup with content, uploads and a git bundle', async () => {
    const browser = client(admin.base);
    await browser.signIn();
    const response = await browser.request('/admin/backup');
    assert.equal(response.headers.get('content-type'), 'application/gzip');
    const files = await readdir(admin.config.backupsDir);
    const listing = execFileSync('tar', ['-tzf', path.join(admin.config.backupsDir, files[0])], { encoding: 'utf8' });
    assert.match(listing, /src\/data\/products\/hac-ky-tu-150g\.json/);
    assert.match(listing, /public\/assets\/images\/uploads\//);
    assert.match(listing, /repo\.bundle/);
  });
});
