// Local git history for content changes (#48). Each save becomes one commit on the VPS.
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);
export const CONTENT_PATHS = ['src/data', 'public/assets/images/uploads'];

export async function isGitRepo(root) {
  try { await execFile('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root }); return true; } catch { return false; }
}

/** Commits pending changes under the content paths. Returns the short hash, or null if nothing changed. */
export async function commitContent(root, message, user = 'admin') {
  if (!(await isGitRepo(root))) return null;
  await execFile('git', ['add', '-A', '--', ...CONTENT_PATHS], { cwd: root });
  try {
    await execFile('git', ['diff', '--cached', '--quiet'], { cwd: root });
    return null;
  } catch {
    // Non-zero exit: there are staged changes to commit.
  }
  await execFile('git', ['-c', `user.name=Quản trị (${user})`, '-c', 'user.email=admin@localhost', 'commit', '--quiet', '-m', message], { cwd: root });
  const { stdout } = await execFile('git', ['rev-parse', '--short', 'HEAD'], { cwd: root });
  return stdout.trim();
}

export async function recentCommits(root, count = 10) {
  if (!(await isGitRepo(root))) return [];
  const { stdout } = await execFile('git', ['log', `-${count}`, '--format=%h%x09%cI%x09%an%x09%s', '--', ...CONTENT_PATHS], { cwd: root });
  return stdout.trim().split('\n').filter(Boolean).map((line) => {
    const [hash, date, author, subject] = line.split('\t');
    return { hash, date, author, subject };
  });
}
