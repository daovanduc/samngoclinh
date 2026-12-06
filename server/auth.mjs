// Owner sign-in for the admin (#48): scrypt password hashes, in-memory sessions,
// and per-IP throttling of failed sign-ins. No third-party services.
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);
const KEYLEN = 64;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 10) throw new Error('Mật khẩu cần ít nhất 10 ký tự.');
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize('NFC'), salt, KEYLEN, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, N, r, p, saltB64, keyB64] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(String(password).normalize('NFC'), Buffer.from(saltB64, 'base64'), expected.length, { N: Number(N), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

const usersFile = (stateDir) => path.join(stateDir, 'users.json');

export async function loadUsers(stateDir) {
  try { return JSON.parse(await readFile(usersFile(stateDir), 'utf8')); } catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
}

export async function setPassword(stateDir, username, password) {
  if (!/^[a-z0-9._-]{3,32}$/i.test(username)) throw new Error('Tên đăng nhập chỉ gồm chữ, số, dấu chấm, gạch (3–32 ký tự).');
  await mkdir(stateDir, { recursive: true, mode: 0o700 });
  const users = await loadUsers(stateDir);
  users[username] = { hash: await hashPassword(password), updated: new Date().toISOString() };
  const tmp = `${usersFile(stateDir)}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(users, null, 2)}\n`, { mode: 0o600 });
  await rename(tmp, usersFile(stateDir));
}

/** Sessions and sign-in throttling, kept in memory (a restart signs the owner out). */
export function createAuth({ stateDir, sessionHours = 12, now = () => Date.now() }) {
  const sessions = new Map();
  const failures = new Map();
  const WINDOW = 15 * 60 * 1000;
  const MAX_FAILURES = 5;

  const throttled = (ip) => {
    const entry = failures.get(ip);
    if (!entry) return 0;
    if (now() - entry.first > WINDOW) { failures.delete(ip); return 0; }
    return entry.count >= MAX_FAILURES ? Math.ceil((entry.first + WINDOW - now()) / 60000) : 0;
  };

  return {
    throttled,
    async signIn(ip, username, password) {
      const wait = throttled(ip);
      if (wait) return { ok: false, error: `Đăng nhập sai quá nhiều lần. Thử lại sau ${wait} phút.` };
      const users = await loadUsers(stateDir);
      const user = users[String(username || '')];
      // Always run a hash comparison so timing does not reveal whether the user exists.
      const ok = await verifyPassword(password, user?.hash || 'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAA');
      if (!user || !ok) {
        const entry = failures.get(ip);
        if (!entry || now() - entry.first > WINDOW) failures.set(ip, { first: now(), count: 1 });
        else entry.count += 1;
        return { ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu.' };
      }
      failures.delete(ip);
      const token = randomBytes(32).toString('base64url');
      sessions.set(token, { user: username, expires: now() + sessionHours * 3600 * 1000 });
      return { ok: true, token };
    },
    session(token) {
      const entry = token && sessions.get(token);
      if (!entry) return null;
      if (entry.expires < now()) { sessions.delete(token); return null; }
      return entry;
    },
    signOut(token) { sessions.delete(token); },
    sessionSeconds: sessionHours * 3600,
  };
}
