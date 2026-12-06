import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, readlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createPublisher, pruneReleases, switchCurrent } from '../../server/publish.mjs';
import { client, formPairs, startAdmin } from './helpers.mjs';

describe('publish', () => {
  it('keeps the live release when a build fails and reports the error', async () => {
    const releasesDir = await mkdtemp(path.join(os.tmpdir(), 'snl-rel-'));
    const ok = createPublisher({ root: os.tmpdir(), releasesDir, buildCommand: 'mkdir -p "$OUT_DIR" && echo v1 > "$OUT_DIR/index.html"' });
    await ok.request();
    const live = await readlink(path.join(releasesDir, 'current'));
    const broken = createPublisher({ root: os.tmpdir(), releasesDir, buildCommand: 'echo "Lỗi build thử" >&2; exit 1' });
    await broken.request();
    assert.equal(broken.state.status, 'failed');
    assert.match(broken.state.error, /Lỗi build thử/);
    assert.equal(await readlink(path.join(releasesDir, 'current')), live);
    assert.equal(await readFile(path.join(releasesDir, 'current/index.html'), 'utf8'), 'v1\n');
    assert.deepEqual((await readdir(releasesDir)).filter((name) => name !== 'current').length, 1, 'the failed release directory is removed');
  });

  it('queues one follow-up build for saves during a build and keeps the newest releases', async () => {
    const releasesDir = await mkdtemp(path.join(os.tmpdir(), 'snl-rel-'));
    let builds = 0;
    const publisher = createPublisher({ root: os.tmpdir(), releasesDir, keepReleases: 2, buildCommand: 'sleep 0.2; mkdir -p "$OUT_DIR"', log: (line) => { if (line.includes('building')) builds += 1; } });
    publisher.request();
    publisher.request();
    publisher.request();
    await publisher.idle();
    assert.equal(builds, 2);
    await publisher.request();
    await publisher.request();
    const names = (await readdir(releasesDir)).filter((name) => name !== 'current');
    assert.equal(names.length, 2);
    assert.ok(names.includes(await readlink(path.join(releasesDir, 'current'))));
  });

  it('never prunes the live release', async () => {
    const releasesDir = await mkdtemp(path.join(os.tmpdir(), 'snl-rel-'));
    for (const name of ['20260101-000000-000', '20260102-000000-000', '20260103-000000-000']) await mkdir(path.join(releasesDir, name));
    await switchCurrent(releasesDir, '20260101-000000-000');
    await pruneReleases(releasesDir, 1);
    assert.deepEqual((await readdir(releasesDir)).sort(), ['20260101-000000-000', '20260103-000000-000', 'current']);
  });

  it('save → astro build → the new release serves the change', { timeout: 180_000 }, async () => {
    const admin = await startAdmin();
    try {
      const browser = client(admin.base);
      await browser.signIn();
      const pairs = formPairs(await (await browser.request('/admin/c/products/hac-ky-tu-150g')).text())
        .map(([key, value]) => [key, key === 'summary' ? 'Hũ thủy tinh 150g — bản xuất bản thử' : value]);
      assert.equal((await browser.request('/admin/c/products/hac-ky-tu-150g', { method: 'POST', form: pairs })).status, 303);
      await admin.publisher.idle();
      assert.equal(admin.publisher.state.status, 'ok', admin.publisher.state.error);
      const page = await readFile(path.join(admin.config.releasesDir, 'current/products/hac-ky-tu-150g/index.html'), 'utf8');
      assert.match(page, /bản xuất bản thử/);
      const status = await (await browser.request('/admin/status')).json();
      assert.equal(status.release, admin.publisher.state.release);
    } finally {
      await admin.close();
    }
  });
});
