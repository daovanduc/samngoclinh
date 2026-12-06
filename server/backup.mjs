// Backups (#49): a .tar.gz with the content JSON, uploaded images and a git bundle of the
// full history. Nightly via the systemd timer in deploy/, and on demand from the admin.
import { execFile as execFileCb } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { isGitRepo } from './git.mjs';

const execFile = promisify(execFileCb);

export async function createBackup({ root, backupsDir, keep = 30 }) {
  await mkdir(backupsDir, { recursive: true, mode: 0o700 });
  const name = `samngoclinh-${new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').replace(/\..+/, '')}.tar.gz`;
  const target = path.join(backupsDir, name);
  const work = await mkdtemp(path.join(os.tmpdir(), 'snl-backup-'));
  try {
    const parts = ['src/data'];
    try { await stat(path.join(root, 'public/assets/images/uploads')); parts.push('public/assets/images/uploads'); } catch { /* no uploads yet */ }
    const args = ['-czf', target, '-C', root, ...parts];
    if (await isGitRepo(root)) {
      await execFile('git', ['bundle', 'create', path.join(work, 'repo.bundle'), '--all'], { cwd: root });
      args.push('-C', work, 'repo.bundle');
    }
    await execFile('tar', args);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  await pruneBackups(backupsDir, keep);
  return target;
}

export async function pruneBackups(backupsDir, keep) {
  const files = (await readdir(backupsDir)).filter((file) => /^samngoclinh-.*\.tar\.gz$/.test(file)).sort().reverse();
  const stale = files.slice(keep);
  await Promise.all(stale.map((file) => rm(path.join(backupsDir, file), { force: true })));
  return stale;
}
