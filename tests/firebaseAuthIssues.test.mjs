import assert from 'node:assert/strict';
import test from 'node:test';
import { canRedirectGoogle, getAuthIssue } from '../src/lib/firebase/auth.ts';
import { accountStorageKey, isAccountStorageKey } from '../src/lib/firebase/accountStorage.ts';

test('sanitizes Auth errors and distinguishes Google sign-in outcomes', () => {
  const cases = {
    'auth/popup-closed-by-user': 'popup-closed',
    'auth/cancelled-popup-request': 'popup-closed',
    'auth/popup-blocked': 'popup-blocked',
    'auth/operation-not-supported-in-this-environment': 'popup-blocked',
    'auth/account-exists-with-different-credential': 'provider-conflict',
    'auth/credential-already-in-use': 'provider-conflict',
    'auth/invalid-credential': 'credentials',
    'auth/unauthorized-domain': 'provider-unavailable',
  };
  for (const [code, expected] of Object.entries(cases)) assert.equal(getAuthIssue({ code }), expected);
  assert.equal(getAuthIssue(new Error('unexpected details')), 'unknown');
});

test('limits OAuth redirects to the HTTPS auth handler host', () => {
  const auth = { config: { authDomain: 'example.firebaseapp.com' } };
  assert.equal(canRedirectGoogle(auth, new URL('https://example.firebaseapp.com/account')), true);
  assert.equal(canRedirectGoogle(auth, new URL('http://example.firebaseapp.com/account')), false);
  assert.equal(canRedirectGoogle(auth, new URL('https://smakota.ai.studio/account')), false);
});

test('restricts recovery keys to the active UID, leaving legacy guest keys independent', () => {
  const key = accountStorageKey('test-user', 'smakota-cart');
  assert.ok(isAccountStorageKey(key));
  assert.ok(isAccountStorageKey(key, 'test-user'));
  assert.ok(!isAccountStorageKey(key, 'test'));
  assert.ok(!isAccountStorageKey(key, 'test-user-2'));
  assert.ok(!isAccountStorageKey('smakota-cart'));
});
