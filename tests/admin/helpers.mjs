// Test helpers for the admin (#48, #49): a throwaway copy of the site with its own git history.
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAdmin } from '../../server/app.mjs';
import { setPassword } from '../../server/auth.mjs';
import { loadConfig } from '../../server/config.mjs';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function tempSite() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'snl-admin-'));
  const root = path.join(dir, 'site');
  for (const item of ['src', 'public', 'cms', 'scripts', 'astro.config.mjs', 'package.json']) {
    await cp(path.join(repoRoot, item), path.join(root, item), { recursive: true });
  }
  await symlink(path.join(repoRoot, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
  return { dir, root };
}

/** Starts an admin on a random port against a temporary site copy. */
export async function startAdmin(env = {}) {
  const { dir, root } = await tempSite();
  const config = loadConfig({ CMS_ROOT: root, CMS_STATE_DIR: path.join(dir, 'state'), CMS_RELEASES_DIR: path.join(dir, 'releases'), CMS_PORT: '0', ...env });
  await setPassword(config.stateDir, 'owner', 'mat-khau-rat-dai');
  const admin = await createAdmin(config, { log: () => {} });
  await new Promise((resolve) => admin.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${admin.server.address().port}`;
  return { ...admin, config, root, dir, base, close: () => new Promise((resolve) => admin.server.close(resolve)) };
}

/** Minimal browser-like client: keeps the session cookie and sends a matching Origin. */
export function client(base) {
  let cookie = '';
  const request = async (pathname, { method = 'GET', form, body, headers = {}, origin = base } = {}) => {
    const init = { method, redirect: 'manual', headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}) } };
    if (method === 'POST' && origin) init.headers.Origin = origin;
    if (form) { init.body = new URLSearchParams(form).toString(); init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
    if (body) init.body = body;
    const response = await fetch(base + pathname, init);
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return response;
  };
  return {
    request,
    signIn: (username = 'owner', password = 'mat-khau-rat-dai') => request('/admin/login', { method: 'POST', form: { username, password } }),
  };
}

/** Reads all form controls from server-rendered HTML into [name, value] pairs, like a browser submit. */
export function formPairs(html) {
  const formHtml = html.slice(html.indexOf('data-schema-form'));
  const body = formHtml.slice(0, formHtml.indexOf('</form>')).replace(/<template[\s\S]*?<\/template>/g, '');
  const unescape = (value) => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const pairs = [];
  for (const match of body.matchAll(/<input\b([^>]*)>|<textarea\b([^>]*)>([\s\S]*?)<\/textarea>|<select\b([^>]*)>([\s\S]*?)<\/select>/g)) {
    const attrs = match[1] ?? match[2] ?? match[4];
    const name = attrs.match(/\bname="([^"]*)"/)?.[1];
    if (!name) continue;
    if (match[1] !== undefined) {
      const type = attrs.match(/\btype="([^"]*)"/)?.[1] || 'text';
      if (type === 'file') continue;
      if (type === 'checkbox' && !/\bchecked\b/.test(attrs)) continue;
      pairs.push([unescape(name), unescape(attrs.match(/\bvalue="([^"]*)"/)?.[1] ?? '')]);
    } else if (match[2] !== undefined) pairs.push([unescape(name), unescape(match[3])]);
    else pairs.push([unescape(name), unescape(match[5].match(/<option value="([^"]*)" selected>/)?.[1] ?? '')]);
  }
  return pairs;
}
