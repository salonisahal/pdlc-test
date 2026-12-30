import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  generateManageToken, generatePnr, hashIp, hashToken, maskEmail, maskPhone, safeEqual,
} from '../lib/security.js';
import { validateManage } from '../lib/validate.js';

test('PNRs are 10 unambiguous characters and differ', () => {
  const seen = new Set();
  for (let i = 0; i < 500; i += 1) {
    const pnr = generatePnr();
    assert.match(pnr, /^[A-HJ-NP-Z2-9]{10}$/);
    seen.add(pnr);
  }
  assert.equal(seen.size, 500);
});

test('manage tokens carry 256 bits and pass validation', () => {
  const t = generateManageToken();
  assert.equal(Buffer.from(t, 'base64url').length, 32);
  assert.doesNotThrow(() => validateManage({ pnr: generatePnr(), manageToken: t }));
  assert.notEqual(generateManageToken(), t);
});

test('token hash is stable, hex and not the token', () => {
  const t = generateManageToken();
  assert.equal(hashToken(t), hashToken(t));
  assert.match(hashToken(t), /^[0-9a-f]{64}$/);
  assert.ok(!hashToken(t).includes(t));
});

test('safeEqual compares strings of any length', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('abc', undefined), false);
});

test('IP hash is keyed and does not contain the IP', () => {
  const a = hashIp('203.0.113.7', 'k1');
  assert.equal(a.length, 32);
  assert.ok(!a.includes('203'));
  assert.notEqual(a, hashIp('203.0.113.7', 'k2'));
  assert.equal(hashIp(null, 'k1'), null);
});

test('email and phone are masked', () => {
  assert.equal(maskEmail('asha.k@example.com'), 'a***@example.com');
  assert.equal(maskEmail('bad'), '***');
  assert.equal(maskPhone('+919876543210'), '********3210');
  assert.equal(maskPhone(null), null);
  assert.equal(maskPhone('123'), '****');
});
