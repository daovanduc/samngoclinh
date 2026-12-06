// The self-hosted admin (#48, #49): an HTTP server mounted at /admin behind Caddy.
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createAuth } from './auth.mjs';
import { createBackup } from './backup.mjs';
import { createContent, slugify } from './content.mjs';
import { escapeHtml, parseFields, renderFields, unflatten } from './forms.mjs';
import { commitContent, recentCommits } from './git.mjs';
import { createPublisher } from './publish.mjs';
import { entryUrl, loadSchema } from './schema.mjs';
import * as views from './views.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const STATIC = { 'admin.css': 'text/css; charset=utf-8', 'admin.js': 'text/javascript; charset=utf-8' };
const MEDIA_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' };
const COOKIE = 'snl_admin';
const FORM_LIMIT = 2 * 1024 * 1024;
const UPLOAD_LIMIT = 25 * 1024 * 1024;
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(new HttpError(413, 'Dữ liệu gửi lên quá lớn.')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const parseCookies = (header = '') => Object.fromEntries(header.split(';').map((part) => part.trim().split('=')).filter(([key]) => key).map(([key, ...rest]) => [key, decodeURIComponent(rest.join('='))]));

export async function createAdmin(config, { log = console.log } = {}) {
  const schema = await loadSchema(config.schemaFile);
  const content = createContent({ root: config.root, schema });
  const auth = createAuth({ stateDir: config.stateDir, sessionHours: config.sessionHours });
  const publisher = createPublisher({ root: config.root, releasesDir: config.releasesDir, keepReleases: config.keepReleases, buildCommand: config.buildCommand, log });
  await publisher.init();
  const uploadsDir = path.join(config.root, schema.mediaFolder);

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS, ...headers });
    res.end(body);
  };
  const redirect = (res, location, headers = {}) => send(res, 303, '', { Location: location, ...headers });
  const json = (res, status, data) => send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8' });

  const clientIp = (req) => {
    const socketIp = req.socket.remoteAddress || '';
    const forwarded = req.headers['x-forwarded-for'];
    // Only trust X-Forwarded-For from the local reverse proxy (Caddy).
    if (forwarded && /^(::ffff:)?127\.|^::1$/.test(socketIp)) return String(forwarded).split(',').pop().trim();
    return socketIp;
  };

  const sameOrigin = (req) => {
    const origin = req.headers.origin;
    if (!origin) return false;
    const proto = req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http');
    return origin === config.siteOrigin || origin === `${proto}://${req.headers.host}`;
  };

  const cookie = (token, maxAge) => `${COOKIE}=${token}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${config.secureCookies ? '; Secure' : ''}`;

  async function relations() {
    const result = {};
    for (const collection of schema.collections) {
      const entries = await content.listEntries(collection);
      result[collection.name] = entries.filter(({ data }) => !data.archived).map(({ slug, data }) => ({ value: slug, label: data.title || slug }));
    }
    return result;
  }

  const afterSave = async (message, user) => {
    const hash = await commitContent(config.root, message, user).catch((error) => { log(`git: ${error.message}`); return null; });
    if (config.autoPublish) publisher.request(message);
    return hash;
  };

  async function formParams(req) {
    const body = await readBody(req, FORM_LIMIT);
    return new URLSearchParams(body.toString('utf8'));
  }

  // ---------- Route handlers ----------

  async function collectionRoute(req, res, user, collection, slug, url) {
    const back = { href: `/admin/c/${collection.name}/`, label: collection.label };
    const isNew = slug === 'new';
    if (!isNew && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return send(res, 404, views.notFoundPage(user));
    const existing = isNew ? null : await content.readEntry(collection, slug);
    if (!isNew && !existing) return send(res, 404, views.notFoundPage(user));
    const action = `/admin/c/${collection.name}/${slug}`;
    const slugField = (value) => (isNew && collection.name !== 'news'
      ? `<div class="field"><label for="__slug">Đường dẫn (slug)</label><input id="__slug" name="__slug" value="${escapeHtml(value)}" placeholder="tự tạo từ tên"><p class="hint">Để trống sẽ tự tạo từ tên, ví dụ “sam-ngoc-linh-500ml”. Không đổi được sau khi tạo.</p></div>`
      : '');
    const render = async (data, errors = [], saved = false, requested = '') => send(res, errors.length ? 422 : 200, views.editPage({
      user, active: back.href, back, action, errors, saved,
      title: isNew ? `Thêm ${String(collection.label_singular || '').toLowerCase()}` : (existing.title || slug),
      slugField: slugField(requested),
      formHtml: renderFields(collection.fields, data, '', { relations: await relations() }),
      archive: isNew ? null : { action: `${action}/archive`, archived: Boolean(existing.archived) },
      viewUrl: isNew || existing.archived ? '' : entryUrl(collection.name, slug),
    }));

    if (req.method === 'GET') return render(existing, [], url.searchParams.has('saved'));
    const params = await formParams(req);
    const data = parseFields(collection.fields, unflatten([...params].filter(([key]) => key !== '__slug')), existing || {});
    const requestedSlug = (params.get('__slug') || '').trim();
    const result = await content.saveEntry(collection, isNew ? null : slug, data, { requestedSlug });
    if (result.errors.length) return render(data, result.errors, false, requestedSlug);
    await afterSave(`${isNew ? 'Thêm' : 'Sửa'} ${String(collection.label_singular || collection.label).toLowerCase()}: ${data.title || result.slug}`, user.user);
    return redirect(res, `/admin/c/${collection.name}/${result.slug}?saved=1`);
  }

  async function archiveRoute(req, res, user, collection, slug) {
    const params = await formParams(req);
    const archived = params.get('archived') === '1';
    const result = await content.setArchived(collection, slug, archived);
    if (result.errors.length) {
      const existing = await content.readEntry(collection, slug);
      if (!existing) return send(res, 404, views.notFoundPage(user));
      return send(res, 422, views.editPage({
        user, active: `/admin/c/${collection.name}/`, back: { href: `/admin/c/${collection.name}/`, label: collection.label },
        action: `/admin/c/${collection.name}/${slug}`, errors: result.errors, title: existing.title || slug,
        formHtml: renderFields(collection.fields, existing, '', { relations: await relations() }),
        archive: { action: `/admin/c/${collection.name}/${slug}/archive`, archived: Boolean(existing.archived) },
      }));
    }
    const existing = await content.readEntry(collection, slug);
    await afterSave(`${archived ? 'Ẩn' : 'Hiện lại'} ${String(collection.label_singular || '').toLowerCase()}: ${existing?.title || slug}`, user.user);
    return redirect(res, `/admin/c/${collection.name}/${slug}?saved=1`);
  }

  async function pageRoute(req, res, user, page, url) {
    const action = `/admin/p/${page.name}/`;
    const existing = await content.readPage(page);
    const render = async (data, errors = [], saved = false) => send(res, errors.length ? 422 : 200, views.editPage({
      user, active: action, back: { href: '/admin/', label: 'Tổng quan' }, action, errors, saved, title: page.label,
      formHtml: renderFields(page.fields, data, '', { relations: await relations() }), viewUrl: page.preview_path,
    }));
    if (req.method === 'GET') return render(existing, [], url.searchParams.has('saved'));
    const params = await formParams(req);
    const data = parseFields(page.fields, unflatten(params), existing);
    const result = await content.savePage(page, data);
    if (result.errors.length) return render(data, result.errors);
    await afterSave(`Sửa ${page.label}`, user.user);
    return redirect(res, `${action}?saved=1`);
  }

  async function uploadRoute(req, res) {
    const body = await readBody(req, UPLOAD_LIMIT);
    let image = sharp(body, { failOn: 'error' });
    const meta = await image.metadata().catch(() => null);
    if (!meta || !['jpeg', 'png', 'webp'].includes(meta.format)) return json(res, 415, { error: 'Chỉ nhận ảnh JPG, PNG hoặc WebP.' });
    const original = decodeURIComponent(String(req.headers['x-file-name'] || 'anh'));
    const base = slugify(original.replace(/\.[^.]+$/, '')) || 'anh';
    const ext = meta.format === 'jpeg' ? 'jpg' : meta.format;
    image = image.rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true });
    if (ext === 'jpg') image = image.jpeg({ quality: 85, mozjpeg: true });
    if (ext === 'png') image = image.png({ compressionLevel: 9 });
    if (ext === 'webp') image = image.webp({ quality: 85 });
    await mkdir(uploadsDir, { recursive: true });
    const name = `${base.slice(0, 60)}-${randomBytes(3).toString('hex')}.${ext}`;
    await writeFile(path.join(uploadsDir, name), await image.toBuffer());
    return json(res, 200, { path: `${schema.publicFolder}/${name}` });
  }

  async function mediaRoute(res, urlPath) {
    const relative = decodeURIComponent(urlPath.slice('/admin/media'.length));
    const file = path.resolve(config.publicDir, `.${relative}`);
    const ext = path.extname(file).toLowerCase();
    if (!file.startsWith(path.join(config.publicDir, 'assets') + path.sep) || !MEDIA_TYPES[ext]) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    try { await stat(file); } catch { return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' }); }
    res.writeHead(200, { 'Content-Type': MEDIA_TYPES[ext], 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" });
    createReadStream(file).pipe(res);
  }

  async function backupRoute(res) {
    const file = await createBackup({ root: config.root, backupsDir: config.backupsDir, keep: config.keepBackups });
    const info = await stat(file);
    res.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Length': info.size, 'Content-Disposition': `attachment; filename="${path.basename(file)}"`, 'Cache-Control': 'no-store' });
    createReadStream(file).pipe(res);
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://admin.local');
    const { pathname } = url;
    if (pathname === '/admin') return redirect(res, '/admin/');
    if (!pathname.startsWith('/admin/')) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });

    const staticMatch = pathname.match(/^\/admin\/static\/([a-z.]+)$/);
    if (staticMatch && STATIC[staticMatch[1]]) {
      return send(res, 200, await readFile(path.join(here, 'public', staticMatch[1])), { 'Content-Type': STATIC[staticMatch[1]], 'Cache-Control': 'no-cache' });
    }
    if (req.method === 'POST' && !sameOrigin(req)) return send(res, 403, 'Yêu cầu bị từ chối (sai nguồn gửi).', { 'Content-Type': 'text/plain; charset=utf-8' });
    if (!['GET', 'POST'].includes(req.method)) return send(res, 405, 'Method not allowed', { 'Content-Type': 'text/plain' });

    const token = parseCookies(req.headers.cookie)[COOKIE];
    const session = auth.session(token);

    if (pathname === '/admin/login') {
      if (req.method === 'GET') return session ? redirect(res, '/admin/') : send(res, 200, views.loginPage());
      const params = await formParams(req);
      const result = await auth.signIn(clientIp(req), params.get('username'), params.get('password') || '');
      if (!result.ok) return send(res, 401, views.loginPage({ error: result.error, username: params.get('username') || '' }));
      return redirect(res, '/admin/', { 'Set-Cookie': cookie(result.token, auth.sessionSeconds) });
    }
    if (!session) {
      if (pathname === '/admin/status' || pathname === '/admin/upload') return json(res, 401, { error: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.' });
      return redirect(res, '/admin/login');
    }
    if (pathname === '/admin/logout' && req.method === 'POST') {
      auth.signOut(token);
      return redirect(res, '/admin/login', { 'Set-Cookie': cookie('', 0) });
    }
    if (pathname === '/admin/') {
      const counts = {};
      for (const collection of schema.collections) counts[collection.name] = (await content.listEntries(collection)).filter(({ data }) => !data.archived).length;
      return send(res, 200, views.dashboardPage({ user: session, counts, commits: await recentCommits(config.root), publish: publisher.state }));
    }
    if (pathname === '/admin/status') return json(res, 200, publisher.state);
    if (pathname === '/admin/publish' && req.method === 'POST') { publisher.request('xuất bản thủ công'); return redirect(res, '/admin/'); }
    if (pathname === '/admin/upload' && req.method === 'POST') return uploadRoute(req, res);
    if (pathname === '/admin/backup') return backupRoute(res);
    if (pathname.startsWith('/admin/media/')) return mediaRoute(res, pathname);

    const listMatch = pathname.match(/^\/admin\/c\/([a-z]+)\/$/);
    if (listMatch && schema.collection(listMatch[1]) && req.method === 'GET') {
      const collection = schema.collection(listMatch[1]);
      return send(res, 200, views.listPage({ user: session, collection, entries: await content.listEntries(collection), urlOf: (slug) => entryUrl(collection.name, slug) }));
    }
    const archiveMatch = pathname.match(/^\/admin\/c\/([a-z]+)\/([a-z0-9-]+)\/archive$/);
    if (archiveMatch && schema.collection(archiveMatch[1]) && req.method === 'POST') return archiveRoute(req, res, session, schema.collection(archiveMatch[1]), archiveMatch[2]);
    const entryMatch = pathname.match(/^\/admin\/c\/([a-z]+)\/([a-z0-9-]+)$/);
    if (entryMatch && schema.collection(entryMatch[1])) return collectionRoute(req, res, session, schema.collection(entryMatch[1]), entryMatch[2], url);
    const pageMatch = pathname.match(/^\/admin\/p\/([a-z-]+)\/$/);
    if (pageMatch && schema.page(pageMatch[1])) return pageRoute(req, res, session, schema.page(pageMatch[1]), url);
    return send(res, 404, views.notFoundPage(session));
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (!(error instanceof HttpError)) log(`admin error: ${error.stack || error.message}`);
      if (!res.headersSent) send(res, error.status || 500, escapeHtml(error instanceof HttpError ? error.message : 'Có lỗi xảy ra trên máy chủ. Vui lòng thử lại.'), { 'Content-Type': 'text/plain; charset=utf-8' });
      else res.end();
    });
  });

  return { server, publisher, content, schema, auth };
}
