import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  DUMMY_HASH,
  newSessionToken,
  hashToken,
  sessionCookie,
  parseCookies,
  maskEmail,
  maskPhone,
  ipPrefix,
  SESSION_COOKIE,
} from '../lib/security.js';
import { splitStatements } from '../lib/sql.js';
import { readFileSync, readdirSync } from 'node:fs';

test('passwords are hashed with a salt and verified', async () => {
  const a = await hashPassword('correct horse battery');
  const b = await hashPassword('correct horse battery');
  assert.match(a, /^scrypt\$16384\$8\$1\$/);
  assert.notEqual(a, b, 'salt makes each hash different');
  assert.ok(!a.includes('correct horse'));
  assert.equal(await verifyPassword('correct horse battery', a), true);
  assert.equal(await verifyPassword('wrong password!!', a), false);
  assert.equal(await verifyPassword('anything', 'plain-text'), false);
  assert.equal(await verifyPassword('anything', DUMMY_HASH), false);
});

test('session tokens are random and stored only as hashes', () => {
  const t = newSessionToken();
  assert.ok(t.length >= 43);
  assert.notEqual(t, newSessionToken());
  assert.match(hashToken(t), /^[0-9a-f]{64}$/);
  const c = sessionCookie(t);
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=28800']) assert.ok(c.includes(flag), flag);
  assert.equal(parseCookies(`a=1; ${SESSION_COOKIE}=${t}`)[SESSION_COOKIE], t);
  assert.deepEqual(parseCookies(undefined), {});
});

test('personal data is masked', () => {
  assert.equal(maskEmail('jane.doe@example.com'), 'j***@example.com');
  assert.equal(maskEmail('bad'), '***');
  assert.equal(maskPhone('+91 98765 43210'), '********3210');
  assert.equal(maskPhone('12'), '****');
});

test('client addresses are truncated', () => {
  assert.equal(ipPrefix('203.0.113.77'), '203.0.113.0/24');
  assert.equal(ipPrefix('203.0.113.77, 10.0.0.1'), '203.0.113.0/24');
  assert.equal(ipPrefix('2001:db8:abcd:12::1'), '2001:db8:abcd::/48');
  assert.equal(ipPrefix('::ffff:198.51.100.9'), '198.51.100.0/24');
  assert.equal(ipPrefix('garbage'), null);
  assert.equal(ipPrefix(''), null);
});

test('migrations split into statements with no stray ";"', () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql'))) {
    const stmts = splitStatements(readFileSync(new URL(f, dir), 'utf8'));
    assert.ok(stmts.length > 0, f);
    for (const s of stmts) assert.ok(!s.includes(';'), `${f}: ";" inside a statement`);
  }
});
