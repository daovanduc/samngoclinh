// Publish on save (#49): builds the static site into a new release directory, then
// atomically repoints `current` at it. One build at a time; saves during a build queue
// exactly one follow-up build. A failed build leaves the live release untouched.
import { spawn } from 'node:child_process';
import { lstat, mkdir, readdir, readlink, rename, rm, symlink } from 'node:fs/promises';
import path from 'node:path';

const stamp = (date = new Date()) => date.toISOString().replace(/[-:]/g, '').replace('T', '-').replace(/\..+/, '') + `-${String(date.getMilliseconds()).padStart(3, '0')}`;

function run(command, args, options) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const collect = (chunk) => { output = (output + chunk).slice(-20000); };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', (error) => resolve({ code: 1, output: `${output}\n${error.message}` }));
    child.on('close', (code) => resolve({ code, output }));
  });
}

export async function currentRelease(releasesDir) {
  try { return path.basename(await readlink(path.join(releasesDir, 'current'))); } catch { return null; }
}

/** Points releases/current at `name` atomically (symlink + rename). */
export async function switchCurrent(releasesDir, name) {
  const tmp = path.join(releasesDir, `.current-${process.pid}-${Date.now()}`);
  await symlink(name, tmp);
  await rename(tmp, path.join(releasesDir, 'current'));
}

/** Deletes old release directories, keeping the newest `keep` and whatever `current` points to. */
export async function pruneReleases(releasesDir, keep) {
  const live = await currentRelease(releasesDir);
  const entries = [];
  for (const name of await readdir(releasesDir)) {
    if (name === 'current' || name.startsWith('.')) continue;
    const info = await lstat(path.join(releasesDir, name));
    if (info.isDirectory()) entries.push(name);
  }
  entries.sort().reverse();
  const stale = entries.slice(keep).filter((name) => name !== live);
  await Promise.all(stale.map((name) => rm(path.join(releasesDir, name), { recursive: true, force: true })));
  return stale;
}

export function createPublisher({ root, releasesDir, keepReleases = 5, buildCommand = '', log = () => {} }) {
  const state = { status: 'idle', release: null, startedAt: null, finishedAt: null, error: null, queued: false, reason: null };
  let running = null;

  async function build(dir) {
    const env = { ...process.env, OUT_DIR: dir };
    if (buildCommand) return run('sh', ['-c', buildCommand], { cwd: root, env });
    const astro = await run(process.execPath, [path.join(root, 'node_modules/astro/astro.js'), 'build', '--outDir', dir], { cwd: root, env });
    if (astro.code !== 0) return astro;
    // Astro leaves empty data-store modules in an outDir outside the project; they are not part of the site.
    await Promise.all(['content-assets.mjs', 'content-modules.mjs'].map((file) => rm(path.join(dir, file), { force: true })));
    const optimize = await run(process.execPath, [path.join(root, 'scripts/optimize-images.js'), dir], { cwd: root, env });
    return { code: optimize.code, output: `${astro.output}\n${optimize.output}` };
  }

  async function once(reason) {
    await mkdir(releasesDir, { recursive: true });
    const name = stamp();
    const dir = path.join(releasesDir, name);
    Object.assign(state, { status: 'building', startedAt: new Date().toISOString(), finishedAt: null, error: null, reason });
    log(`publish: building ${name} (${reason})`);
    const result = await build(dir);
    if (result.code !== 0) {
      await rm(dir, { recursive: true, force: true });
      Object.assign(state, { status: 'failed', finishedAt: new Date().toISOString(), error: result.output.split('\n').slice(-40).join('\n') });
      log(`publish: build ${name} failed`);
      return;
    }
    await switchCurrent(releasesDir, name);
    await pruneReleases(releasesDir, keepReleases);
    Object.assign(state, { status: 'ok', release: name, finishedAt: new Date().toISOString() });
    log(`publish: ${name} is live`);
  }

  async function loop(reason) {
    try {
      let next = reason;
      while (next) {
        state.queued = false;
        await once(next);
        next = state.queued ? 'thay đổi mới trong lúc xuất bản' : null;
      }
    } finally {
      running = null;
    }
  }

  return {
    state,
    /** Starts a build, or queues one if a build is running. Returns a promise for the current run. */
    request(reason = 'lưu nội dung') {
      if (running) { state.queued = true; return running; }
      running = loop(reason);
      return running;
    },
    idle: () => running ?? Promise.resolve(),
    async init() {
      state.release = await currentRelease(releasesDir);
      if (state.release) state.status = 'ok';
      return state.release;
    },
  };
}
