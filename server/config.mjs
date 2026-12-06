// Runtime settings for the self-hosted admin (#48). All paths can be overridden
// with environment variables so the same code runs in development, tests and on the VPS.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export function loadConfig(env = process.env) {
  const root = path.resolve(env.CMS_ROOT || path.join(here, '..'));
  return {
    root,
    dataDir: path.join(root, 'src/data'),
    publicDir: path.join(root, 'public'),
    schemaFile: path.join(root, 'cms/schema.yml'),
    // Users, sessions and backups live outside the repository and the web root.
    stateDir: path.resolve(env.CMS_STATE_DIR || path.join(root, 'cms-data')),
    // Published static releases; Caddy serves `${releasesDir}/current`.
    releasesDir: path.resolve(env.CMS_RELEASES_DIR || path.join(root, 'releases')),
    backupsDir: path.resolve(env.CMS_BACKUPS_DIR || path.join(env.CMS_STATE_DIR || path.join(root, 'cms-data'), 'backups')),
    keepBackups: Number(env.CMS_KEEP_BACKUPS || 30),
    host: env.CMS_HOST || '127.0.0.1',
    port: Number(env.CMS_PORT || 8787),
    // Public origin of the site (e.g. https://thaonguyensamngoclinh.vn). Used for the Origin check on POSTs.
    siteOrigin: env.CMS_SITE_ORIGIN || '',
    secureCookies: env.CMS_SECURE_COOKIES ? env.CMS_SECURE_COOKIES === '1' : env.NODE_ENV === 'production',
    sessionHours: Number(env.CMS_SESSION_HOURS || 12),
    autoPublish: env.CMS_AUTO_PUBLISH !== '0',
    gitCommits: env.CMS_GIT !== '0',
    keepReleases: Number(env.CMS_KEEP_RELEASES || 5),
    buildCommand: env.CMS_BUILD_COMMAND || '',
  };
}
