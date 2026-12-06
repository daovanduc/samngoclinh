import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createAuth, hashPassword, setPassword, verifyPassword } from '../../server/auth.mjs';

describe('admin auth', () => {
  it('hashes with scrypt and verifies only the right password', async () => {
    const hash = await hashPassword('mot-mat-khau-dai');
    assert.match(hash, /^scrypt\$/);
    assert.equal(await verifyPassword('mot-mat-khau-dai', hash), true);
    assert.equal(await verifyPassword('sai-mat-khau', hash), false);
    await assert.rejects(hashPassword('ngan'), /10 ký tự/);
  });

  it('stores users outside the web root with private permissions and no default account', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'snl-auth-'));
    const auth = createAuth({ stateDir: dir });
    assert.equal((await auth.signIn('1.1.1.1', 'admin', 'admin')).ok, false);
    await setPassword(dir, 'owner', 'mat-khau-rat-dai');
    const users = JSON.parse(await readFile(path.join(dir, 'users.json'), 'utf8'));
    assert.ok(!JSON.stringify(users).includes('mat-khau-rat-dai'));
    assert.equal((await stat(path.join(dir, 'users.json'))).mode & 0o777, 0o600);
  });

  it('throttles repeated failures per IP and expires sessions', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'snl-auth-'));
    await setPassword(dir, 'owner', 'mat-khau-rat-dai');
    let now = 0;
    const auth = createAuth({ stateDir: dir, sessionHours: 1, now: () => now });
    for (let i = 0; i < 5; i += 1) assert.equal((await auth.signIn('9.9.9.9', 'owner', 'sai')).ok, false);
    const blocked = await auth.signIn('9.9.9.9', 'owner', 'mat-khau-rat-dai');
    assert.equal(blocked.ok, false);
    assert.match(blocked.error, /quá nhiều lần/);
    assert.equal((await auth.signIn('8.8.8.8', 'owner', 'mat-khau-rat-dai')).ok, true, 'other IPs are not blocked');
    now += 16 * 60 * 1000;
    const signedIn = await auth.signIn('9.9.9.9', 'owner', 'mat-khau-rat-dai');
    assert.equal(signedIn.ok, true);
    assert.ok(auth.session(signedIn.token));
    now += 61 * 60 * 1000;
    assert.equal(auth.session(signedIn.token), null);
  });
});
