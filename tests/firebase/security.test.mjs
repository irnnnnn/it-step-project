import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createRestFirestore } from '../../server/firestoreRest.ts';
import { runAssistantDiagnostics } from '../../server/assistantDiagnostics.ts';
import { createQuotaFirestore, openFirestoreQuota, quotaCollection } from '../../server/assistantQuotaFirestore.ts';
import { freeLimits, quotaOwner } from '../../server/assistantQuotaPolicy.ts';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  collection, connectFirestoreEmulator, deleteDoc, disableNetwork, doc, enableNetwork, getDoc, getDocs,
  limit, query, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch,
} from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseServices } from '../../src/lib/firebase/client.ts';
import { ACCOUNT_DEFAULTS } from '../../src/lib/accountDefaults.ts';
import { createUserRepository } from '../../src/lib/firebase/repository.ts';
import { previewGuestImport } from '../../src/lib/firebase/guestImport.ts';

const projectId = 'demo-smakota';
const assistantQuotaEnv = {
  NODE_ENV: 'test', ASSISTANT_AUTH_EMULATOR: '1', ASSISTANT_AUTH_PROJECT_ID: projectId,
  ASSISTANT_QUOTA_PROJECT_ID: 'demo-smakota-quota', ASSISTANT_QUOTA_BACKEND: 'firestore',
};
const runWorker = promisify(execFile);
async function acquireInWorker(uid, now, limits) {
  const worker = fileURLToPath(new URL('../fixtures/assistantQuotaWorker.mjs', import.meta.url));
  const { stdout } = await runWorker(process.execPath,
    ['--import', 'tsx', worker, uid, String(now), JSON.stringify(limits)], { timeout: 20_000 });
  return JSON.parse(stdout);
}
const monday = '2026-12-07';
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.match(firestoreHost ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(authHost ?? '', /^127\.0\.0\.1:\d+$/);
assert.equal(process.env.GCLOUD_PROJECT, projectId);

let env, quotaEnv;
const path = (db, uid, name, id) => doc(db, 'users', uid, name, id);
const envelope = (data) => ({
  schemaVersion: 1, revision: 1, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), deleted: false, data,
});
const settings = { language: 'uk', theme: 'light', shoppingView: 'overview' };
const entry = { week: monday, entryId: 'dinner', recipeId: 'vegetable-ragout', day: 'mon', meal: 'dinner',
  servings: 2, source: 'manual', pinned: false, leftoverOf: null, position: 0 };
const user = (uid) => env.authenticatedContext(uid).firestore();
const repository = (db, uid = 'alice') => createUserRepository(db, { currentUser: { uid } });
const command = (sourceId, changes, kind = 'purchase') => ({ kind, sourceId, changes });
const stock = (ingredientId, quantity, expectedRevision = null) => ({ ingredientId, expectedRevision, stock: { quantity, unit: 'g' } });
const failure = (code) => (error) => error.code === code;

before(async () => {
  const [host, port] = firestoreHost.split(':');
  env = await initializeTestEnvironment({ projectId, firestore: {
    host, port: Number(port), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
  } });
  quotaEnv = await initializeTestEnvironment({ projectId: assistantQuotaEnv.ASSISTANT_QUOTA_PROJECT_ID, firestore: {
    host, port: Number(port), rules: "rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { match /{doc=**} { allow read, write: if false; } } }",
  } });
});
beforeEach(async () => { await env.clearFirestore(); await quotaEnv.clearFirestore(); });
after(async () => { await env?.cleanup(); await quotaEnv?.cleanup(); });

test('denies guests, other UIDs, undeclared collections, and user writes to system entitlements', async () => {
  const alice = user('alice');
  const bob = user('bob');
  const guest = env.unauthenticatedContext().firestore();
  await assertSucceeds(setDoc(path(alice, 'alice', 'settings', 'main'), envelope(settings)));
  await assertSucceeds(getDoc(path(alice, 'alice', 'settings', 'main')));
  await assertFails(getDoc(path(guest, 'alice', 'settings', 'main')));
  await assertFails(getDoc(path(bob, 'alice', 'settings', 'main')));
  await assertFails(updateDoc(path(bob, 'alice', 'settings', 'main'), { 'data.theme': 'dark' }));
  await assertFails(setDoc(path(guest, 'guest', 'settings', 'main'), envelope(settings)));
  await assertFails(setDoc(path(alice, 'bob', 'settings', 'main'), envelope(settings)));
  await assertFails(getDocs(query(collection(bob, 'users/alice/settings'), limit(2))));
  await assertFails(setDoc(path(alice, 'alice', 'unknown', 'main'), envelope(settings)));
  await assertFails(setDoc(doc(alice, 'users/alice'), { role: 'admin' }));

  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(path(context.firestore(), 'alice', 'system', 'entitlements'), { premium: false, role: 'member' });
  });
  await assertSucceeds(getDoc(path(alice, 'alice', 'system', 'entitlements')));
  await assertFails(getDoc(path(bob, 'alice', 'system', 'entitlements')));
  await assertFails(setDoc(path(alice, 'alice', 'system', 'entitlements'), { premium: true, role: 'admin' }));
  await assertFails(getDoc(path(alice, 'alice', 'system', 'some-other-document')));
  await assertFails(setDoc(path(alice, 'alice', 'profiles', 'main'), envelope({ displayName: 'A', role: 'admin' })));
  await assertFails(setDoc(path(alice, 'alice', 'profiles', 'main'), envelope({ displayName: 'A', premium: true })));
});

test('accepts legacy equipment in synced food preferences and lets owners save the current choices', async () => {
  const alice = user('alice');
  const repo = repository(alice);
  const previous = { ...ACCOUNT_DEFAULTS.foodPreferences, appliances: ['grill', 'airfryer'], allergens: ['eggs'] };
  const ref = path(alice, 'alice', 'foodPreferences', 'main');
  await assertSucceeds(setDoc(ref, envelope(previous)));
  assert.deepEqual((await repo.get('foodPreferences', 'main')).data, previous);
  const current = { ...previous, appliances: ['airfryer', 'waffle_iron'] };
  await assertSucceeds(repo.save('foodPreferences', 'main', current, 1));
  assert.deepEqual((await repo.get('foodPreferences', 'main')).data, current);
  await assertFails(getDoc(path(user('bob'), 'alice', 'foodPreferences', 'main')));
});

test('rejects malformed fields, out-of-range servings, falsified metadata and physical deletion', async () => {
  const db = user('alice');
  const ref = path(db, 'alice', 'menuEntries', 'meal-monday');
  await assertFails(setDoc(ref, envelope({ ...entry, servings: 0 })));
  await assertFails(setDoc(ref, envelope({ ...entry, servings: 1001 })));
  await assertFails(setDoc(ref, envelope({ ...entry, servings: 2.5 })));
  await assertFails(setDoc(ref, envelope({ ...entry, servings: '2' })));
  await assertFails(setDoc(ref, envelope({ ...entry, meal: 'other' })));
  await assertFails(setDoc(ref, envelope({ ...entry, leftoverOf: entry.entryId })));
  await assertFails(setDoc(ref, { ...envelope(entry), ownerId: 'bob' }));
  await assertFails(setDoc(ref, { ...envelope(entry), revision: 2 }));
  await assertFails(setDoc(ref, { ...envelope(entry), createdAt: Timestamp.fromMillis(0) }));
  await assertSucceeds(setDoc(ref, envelope(entry)));
  await assertFails(updateDoc(ref, { revision: 4, updatedAt: serverTimestamp(), 'data.servings': 5 }));
  await assertFails(updateDoc(ref, { revision: 2, updatedAt: serverTimestamp(), schemaVersion: 2 }));
  await assertFails(updateDoc(ref, { revision: 2, updatedAt: serverTimestamp(), createdAt: Timestamp.fromMillis(0) }));
  await assertFails(deleteDoc(ref));
  await assertSucceeds(updateDoc(ref, { revision: 2, updatedAt: serverTimestamp(), 'data.servings': 3 }));
});

test('bounds owner queries and supports revision conflicts, no-op saves and tombstones', async () => {
  const db = user('alice');
  const repo = repository(db);
  assert.equal(await repo.save('menuEntries', 'meal-monday', entry, null), 1);
  assert.equal(await repo.save('menuEntries', 'meal-monday', entry, 1), 1);
  const outcomes = await Promise.allSettled([
    repo.save('menuEntries', 'meal-monday', { ...entry, servings: 3 }, 1),
    repo.save('menuEntries', 'meal-monday', { ...entry, servings: 4 }, 1),
  ]);
  assert.equal(outcomes.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(outcomes.find(({ status }) => status === 'rejected').reason.code, 'conflict');
  await repo.save('menuEntries', 'meal-tuesday', { ...entry, day: 'tue', entryId: 'dinner-tue' }, null);
  const entries = collection(db, 'users/alice/menuEntries');
  await assertFails(getDocs(entries));
  await assertFails(getDocs(query(entries, limit(51))));
  const first = await repo.list('menuEntries', { pageSize: 1, week: monday });
  assert.equal(first.nextId, 'meal-monday');
  const second = await repo.list('menuEntries', { afterId: first.nextId, week: monday });
  assert.deepEqual(second.records.map(({ id }) => id), ['meal-tuesday']);
  await repo.archive('menuEntries', 'meal-monday', 2);
  assert.equal((await repo.get('menuEntries', 'meal-monday')).deleted, true);
  await assert.rejects(repo.save('menuEntries', 'meal-monday', entry, null), failure('conflict'));
  assert.deepEqual((await repo.list('menuEntries')).records.map(({ id }) => id), ['meal-tuesday']);
  await assert.rejects(repository(db, 'bob').get('menuEntries', 'meal-tuesday'), failure('permission-denied'));
});

test('applies a batch once, rejects stale mutations atomically and protects pantry fields and receipts', async () => {
  const db = user('alice');
  const repo = repository(db);
  const ingredients = ['rice', 'potato', 'carrot', 'buckwheat', 'cucumber', 'garlic', 'tomato', 'onion'];
  const request = command('checkout-1', ingredients.map((id) => stock(id, 500)));
  const id = 'a'.repeat(64);
  const pantry = path(db, 'alice', 'pantry', 'rice');
  await assertFails(setDoc(pantry, envelope({ present: true, quantity: 500, unit: 'g', lastOperationId: id })));
  await assertFails(setDoc(path(db, 'alice', 'inventoryOperations', id),
    envelope({ kind: 'purchase', fingerprint: id, stockIds: ['rice'] })));
  const invalidPair = writeBatch(db);
  invalidPair.set(pantry, envelope({ present: true, quantity: 10_001, unit: 'kg', lastOperationId: id }));
  invalidPair.set(path(db, 'alice', 'inventoryOperations', id), envelope({ kind: 'purchase', fingerprint: id, stockIds: ['rice'] }));
  await assertFails(invalidPair.commit());
  assert.equal((await getDoc(pantry)).exists(), false);
  const applied = await repo.commitInventory(request);
  assert.equal(applied.status, 'applied');
  const retry = await repo.commitInventory({ ...request, changes: [...request.changes].reverse() });
  assert.deepEqual(retry, { id: applied.id, status: 'already-applied' });
  assert.equal((await repo.get('pantry', 'rice')).data.quantity, 500);
  assert.equal((await repo.list('pantry')).records.length, ingredients.length);
  await assert.rejects(repo.commitInventory(command('checkout-1', [stock('rice', 501)])), failure('operation-collision'));
  await assert.rejects(repo.commitInventory(command('checkout-stale', [stock('rice', 800), stock('cucumber', 800, 1)])), failure('conflict'));
  assert.equal((await repo.get('pantry', 'cucumber')).data.quantity, 500);
  await assertFails(updateDoc(pantry, { revision: 2, updatedAt: serverTimestamp(), 'data.quantity': 1 }));
  await assertFails(deleteDoc(path(db, 'alice', 'inventoryOperations', applied.id)));
  await assertFails(getDoc(path(user('bob'), 'alice', 'pantry', 'rice')));
  assert.equal((await repo.commitInventory(command('consume-1', [stock('rice', 250, 1)], 'cook'))).status, 'applied');
  assert.equal((await repo.get('pantry', 'rice')).revision, 2);
  await assert.rejects(repo.commitInventory(command('consume-overflow', [stock('rice', 10_000_001, 2)], 'cook')), failure('invalid-data'));
  assert.equal((await repo.commitInventory(command('consume-rest', [{ ingredientId: 'rice', stock: null, expectedRevision: 2 }], 'cook'))).status, 'applied');
  assert.equal((await repo.get('pantry', 'rice')).data.present, false);
  assert.equal((await repo.list('pantry')).records.length, ingredients.length - 1);
});

test('validates a synthetic guest preview against the actual Firestore rules', async () => {
  const wrap = (version, data) => JSON.stringify({ version, data });
  const local = new Map([
    ['smakota-lang', 'uk'],
    ['smakota-theme', 'dark'],
    ['smakota-planner', wrap(4, { menuWeek: monday, legacyMenuWeek: monday, hasInitializedPlan: true,
      menuEntries: [{ id: 'local-entry', recipeId: 'vegetable-ragout', day: 'mon', meal: 'dinner', servings: 2 }],
      recipeSubstitutions: { 'vegetable-ragout': { 5: 'canned-tomatoes' } }, excludedRecipeIds: ['lamingtons'] })],
    ['smakota-cart', wrap(5, { pantryStock: { potato: { quantity: 250, unit: 'g' } }, selectedStoreId: 'atb',
      entries: { rice: { quantity: 1, amount: { value: 500, unit: 'g' }, basis: '350/g' } },
      customItems: [{ id: 'bag', name: 'Ягоди', quantity: 1, category: 'Заморожені продукти', checked: false }],
      cookingHistory: [{ id: 'local-dish', recipeId: 'vegetable-ragout', cookedAt: '2026-12-07T11:00:00.000Z',
        servings: 2, rating: 4, note: '', deductions: [{ pantryId: 'potato', stockUnit: 'g', value: 150, unit: 'g' }] }] })],
    ['smakota-cookbook', wrap(1, { favoriteIds: ['vegetable-ragout'],
      collections: [{ id: 'quick', name: 'Швидко', recipeIds: ['vegetable-ragout'] }],
      notes: { 'vegetable-ragout': 'На вечерю' } })],
  ]);
  const repo = repository(user('alice'));
  const preview = await previewGuestImport({ read: (key) => ({ ok: true, value: local.get(key) ?? null }) }, monday);
  assert.deepEqual(preview.issues, []);
  assert.equal(preview.records.length, 15);
  await Promise.all(preview.records.map(({ collection, id, data }) => repo.save(collection, id, data, null)));
  await repo.commitInventory(preview.inventory[0]);
  assert.equal((await repo.get('plannerPreferences', 'main')).data.store, 'atb');
  assert.equal((await repo.list('shoppingItems', { week: monday })).records.length, 1);
  assert.equal((await repo.list('cookingDeductions')).records[0].data.amount, 150);
});

test('uses Auth and Firestore through the lazy client on emulators and returns an explicit offline failure', async () => {
  const envVars = { VITE_FIREBASE_API_KEY: 'AIza' + 'x'.repeat(35), VITE_FIREBASE_PROJECT_ID: projectId,
    VITE_FIREBASE_AUTH_DOMAIN: 'demo-smakota.firebaseapp.com', VITE_FIREBASE_APP_ID: '1:123456:web:aabbcc' };
  const [authOnly, one, two] = await Promise.all([getFirebaseAuth(envVars), getFirebaseServices(envVars), getFirebaseServices(envVars)]);
  assert.equal(authOnly.status, 'ready');
  assert.equal('db' in authOnly.services, false);
  assert.equal(one.status, 'ready');
  assert.equal(one.services.app, two.services.app);
  assert.equal(one.services.auth, authOnly.services.auth);
  const { app, auth, db } = one.services;
  const [host, port] = firestoreHost.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  connectAuthEmulator(auth, 'http://' + authHost, { disableWarnings: true });
  try {
    assert.throws(() => createUserRepository(db, auth), failure('signed-out'));
    const credential = await createUserWithEmailAndPassword(auth, 'local-fixture@example.invalid', 'emulator-only-password');
    const repo = createUserRepository(db, auth);
    assert.equal(repo.uid, credential.user.uid);
    await repo.save('settings', 'main', settings, null);
    assert.deepEqual((await repo.get('settings', 'main')).data, settings);
    await disableNetwork(db);
    await assert.rejects(repo.get('settings', 'main'), failure('unavailable'));
    assert.deepEqual((await repo.getCached('settings', 'main')).record.data, settings);
    await enableNetwork(db);
    assert.deepEqual((await repo.get('settings', 'main')).data, settings);
    await signOut(auth);
    await assert.rejects(repo.get('settings', 'main'), failure('signed-out'));
  } finally {
    await deleteApp(app);
  }
});

test('loads the same basic profile across concurrent requests and account switches', async () => {
  const { initializeApp } = await import('firebase/app');
  const { getAuth } = await import('firebase/auth');
  const { getFirestore, terminate } = await import('firebase/firestore');
  const { createAuthActions, loadOrCreateProfile } = await import('../../src/lib/firebase/auth.ts');
  const app = initializeApp({ projectId, apiKey: 'demo-local-auth' }, 'profile-test');
  const auth = getAuth(app);
  const db = getFirestore(app);
  connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true });
  const [host, port] = firestoreHost.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  const services = { app, auth, db };
  const actions = createAuthActions(auth, 'http://localhost/account');

  try {
    const email = 'profile-test@example.test';
    const password = 'EmulatedPass1!';
    assert.equal((await actions.signUp('Olena', email, password)).sent, true);
    const user = auth.currentUser;
    const expected = { displayName: 'Olena' };
    assert.deepEqual(await Promise.all([
      loadOrCreateProfile(services, user),
      loadOrCreateProfile(services, user),
    ]), [expected, expected]);
    assert.equal((await createUserRepository(db, auth).get('profiles', 'main')).revision, 1);
    assert.equal(await actions.resend(user), 'cooldown');

    await actions.signOut();
    assert.equal(auth.currentUser, null);
    await createUserWithEmailAndPassword(auth, 'profile-test-other@example.test', password);
    await assert.rejects(loadOrCreateProfile(services, user), failure('signed-out'));
    assert.deepEqual(await loadOrCreateProfile(services, auth.currentUser), { displayName: '' });

    await actions.signOut();
    await actions.signIn(email, password);
    assert.equal(auth.currentUser.uid, user.uid);
    assert.deepEqual(await loadOrCreateProfile(services, auth.currentUser), expected);
    assert.equal((await createUserRepository(db, auth).get('profiles', 'main')).revision, 1);
  } finally {
    await terminate(db);
    await deleteApp(app);
  }
});

test('sync transactions publish deltas, merge disjoint fields and preserve conflicts across clients', async () => {
  const alice = repository(user('alice'));
  const otherDevice = repository(user('alice'));
  const bob = repository(user('bob'), 'bob');
  const first = { collection: 'settings', id: 'main', data: settings };
  const setLanguage = { ...first, data: { ...settings, language: 'en' } };
  const setTheme = { ...first, data: { ...settings, theme: 'dark' } };
  const options = (operationId) => ({ operationId, kind: 'adjust' });
  const firstRevision = await alice.applySync([{ before: null, after: first }], options('settings:first'));
  const baseline = await alice.readSignal();
  assert.equal(firstRevision, baseline.revision);
  assert.equal(await alice.applySync([{ before: first, after: setLanguage }], options('settings:one')), firstRevision + 1);
  assert.equal(await otherDevice.applySync([{ before: first, after: setTheme }], options('settings:two')), firstRevision + 2);
  assert.equal(await otherDevice.applySync([{ before: first, after: setTheme }], options('settings:two')), firstRevision + 2);
  assert.deepEqual((await alice.get('settings', 'main')).data, { ...settings, language: 'en', theme: 'dark' });
  const delta = await otherDevice.readSyncChanges('settings', baseline.time);
  assert.equal(delta.documents.length, 1);
  assert.equal(delta.documents[0].record.data.theme, 'dark');
  await assert.rejects(otherDevice.applySync([{ before: first, after: null }], options('settings:conflict')), failure('conflict'));
  // Another UID cannot see the synchronization marker, data or history.
  assert.equal(await bob.readSignal(), null);
  assert.equal((await bob.readSyncChanges('settings')).documents.length, 0);
  await assertFails(getDoc(path(user('bob'), 'alice', 'syncSignals', 'main')));
  await assertFails(getDoc(path(env.unauthenticatedContext().firestore(), 'alice', 'syncSignals', 'main')));
});

test('inventory, linked history and signal are committed once and reject stale confirmations', async () => {
  const alice = repository(user('alice'));
  const otherDevice = repository(user('alice'));
  const old = { collection: 'pantry', id: 'potato', data: { present: true, quantity: 500, unit: 'g', lastOperationId: '0'.repeat(64) } };
  const reduced = { ...old, data: { ...old.data, quantity: 300 } };
  const dish = { collection: 'cookingHistory', id: 'a'.repeat(64), data: {
    localId: 'same-cook', recipeId: 'vegetable-ragout', cookedAt: '2026-12-07T12:00:00.000Z', servings: 2, rating: null,
    note: '', reversed: false, week: monday, entryId: 'dinner',
  } };
  await alice.applySync([{ before: null, after: old }], { operationId: 'add-stock', kind: 'adjust' });
  const { revision, time } = await alice.readSignal();
  const changes = [{ before: old, after: reduced }, { before: null, after: dish }];
  const opts = { operationId: 'cook-once', kind: 'cook', strictRevision: revision };
  await alice.applySync(changes, opts);
  await otherDevice.applySync(changes, opts);
  assert.equal((await alice.get('pantry', 'potato')).data.quantity, 300);
  const history = await otherDevice.readSyncChanges('cookingHistory', time);
  assert.deepEqual(history.documents.map(({ record }) => record), [dish]);
  await assert.rejects(otherDevice.applySync([{ before: reduced, after: old }], {
    operationId: 'stale-undo', kind: 'undo-cook', strictRevision: revision,
  }), failure('conflict'));
  assert.equal((await otherDevice.get('pantry', 'potato')).data.quantity, 300);
  assert.equal((await alice.list('inventoryOperations')).records.length, 2);
});

test('sync imports replay safely, preserve newer cloud values and paginate current records', async () => {
  const alice = repository(user('alice'));
  const beforeImport = await alice.readSignal();
  const changes = Array.from({ length: 55 }, (_, index) => ({ before: null, after: {
    collection: 'favorites', id: `recipe-${index}`, data: { recipeId: `recipe-${index}`, position: index },
  } }));
  const options = { operationId: 'guest-favorites', kind: 'import', importing: true };
  await alice.applySync(changes, options);
  const revision = (await alice.readSignal()).revision;
  await alice.applySync(changes, options);
  assert.equal((await alice.readSignal()).revision, revision);
  const one = await alice.readSyncChanges('favorites', beforeImport?.time);
  assert.equal(one.documents.length, 50);
  const two = await alice.readSyncChanges('favorites', beforeImport?.time, one.next);
  assert.equal(two.documents.length, 5);
  const item = changes[0].after;
  const saved = { ...item, data: { ...item.data, position: 70 } };
  await alice.applySync([{ before: item, after: saved }], { operationId: 'user-edits', kind: 'adjust' });
  await assert.rejects(alice.applySync(changes, options), failure('conflict'));
  assert.equal((await alice.get('favorites', item.id)).data.position, 70);
});

test('commits a wide inventory change in one transaction using bounded receipts', async () => {
  const { pantryItemIds } = await import('../../src/lib/inventoryTransactions.ts');
  const { ATOMIC_STOCK_LIMIT } = await import('../../src/lib/firebase/userSchema.ts');
  const alice = repository(user('alice'));
  const changes = [...pantryItemIds].slice(0, ATOMIC_STOCK_LIMIT).map((id) => ({ before: null, after: {
    collection: 'pantry', id, data: { present: true, quantity: 50, unit: 'g', lastOperationId: '0'.repeat(64) },
  } }));
  await alice.applySync(changes, { operationId: 'wide-transfer', kind: 'purchase', strictRevision: 0 });
  assert.equal((await alice.list('pantry')).records.length, ATOMIC_STOCK_LIMIT);
  assert.equal((await alice.list('inventoryOperations')).records.length, Math.ceil(ATOMIC_STOCK_LIMIT / 8));
  assert.equal((await alice.readSignal()).revision, 1);
});

test('archives synced menu meals across devices and restores the same document only on explicit undo', async () => {
  const first = repository(user('alice'));
  const second = repository(user('alice'));
  const dish = { collection: 'menuEntries', id: 'meal-first', data: entry };
  const neighbor = { collection: 'menuEntries', id: 'meal-second',
    data: { ...entry, entryId: 'lunch', day: 'tue', position: 1 } };
  await first.applySync([{ before: null, after: dish }, { before: null, after: neighbor }],
    { operationId: 'menu-create', kind: 'adjust' });
  const beforeDeletion = await second.readSignal();

  // A second client changes portions while the first, with an older snapshot, removes a neighboring meal.
  await second.applySync([{ before: neighbor, after: { ...neighbor, data: { ...neighbor.data, servings: 4 } } }],
    { operationId: 'menu-portions', kind: 'adjust' });
  const shifted = { ...neighbor, data: { ...neighbor.data, position: 0 } };
  await first.applySync([{ before: dish, after: null }, { before: neighbor, after: shifted }],
    { operationId: 'menu-delete', kind: 'adjust' });
  const delta = (await second.readSyncChanges('menuEntries', beforeDeletion.time)).documents;
  assert.equal(delta.find(({ key }) => key === 'menuEntries/meal-first').record, null);
  assert.equal((await second.get('menuEntries', neighbor.id)).data.servings, 4);
  const tombstone = await second.get('menuEntries', dish.id);
  assert.equal(tombstone.deleted, true);
  assert.equal(tombstone.revision, 2);
  await assert.rejects(second.applySync([{ before: null, after: dish }], { operationId: 'stale-create', kind: 'adjust' }),
    failure('conflict'));
  await assert.rejects(second.applySync([{ before: dish, after: { ...dish, data: { ...dish.data, servings: 5 } } }],
    { operationId: 'stale-update', kind: 'adjust' }), failure('conflict'));
  assert.equal((await first.get('menuEntries', dish.id)).deleted, true);

  const restore = [{ before: null, after: dish }];
  const undo = { operationId: 'undo-menu-delete', kind: 'adjust', menuUndo: { week: monday, entryId: entry.entryId } };
  await first.applySync(restore, undo);
  await second.applySync(restore, undo);
  const published = await second.list('menuEntries');
  assert.equal(published.records.length, 2);
  assert.equal(published.records.find(({ id }) => id === dish.id).revision, 3);
});

test('overlapping position changes do not block concurrent deletions of different menu meals', async () => {
  const first = repository(user('alice'));
  const second = repository(user('alice'));
  const dish = { collection: 'menuEntries', id: 'dish-1', data: entry };
  const neighbor = { collection: 'menuEntries', id: 'dish-2', data: { ...entry, entryId: 'neighbor', position: 1 } };
  const third = { collection: 'menuEntries', id: 'dish-3', data: { ...entry, entryId: 'third', position: 2 } };
  const move = (before, position) => ({ before, after: { ...before, data: { ...before.data, position } } });
  const opts = (operationId) => ({ operationId, kind: 'adjust' });
  await first.applySync([dish, neighbor, third].map((after) => ({ before: null, after })), opts('three-meals'));
  await second.applySync([{ before: neighbor, after: null }, move(third, 1)], opts('delete-neighbor'));
  await first.applySync([{ before: dish, after: null }, move(neighbor, 0), move(third, 1)], opts('delete-dish'));
  assert.deepEqual((await second.list('menuEntries')).records.map(({ id }) => id), [third.id]);
});

test('personal data uses owner-only singleton documents and retains the legacy sync signal shape', async () => {
  const db = user('alice');
  const repo = repository(db);
  const goals = { goal: 'protein', kcal: 2100, proteinG: 110, fatG: null, carbsG: null };
  const app = { systemTheme: true, recommendations: false, avatar: 'initials' };
  const documents = [
    { collection: 'nutritionGoals', id: 'main', data: goals },
    { collection: 'appPreferences', id: 'main', data: app },
  ];
  const menu = { collection: 'menuEntries', id: 'meal-monday', data: entry };
  await repo.applySync([{ before: null, after: menu }], { operationId: 'menu-create', kind: 'adjust' });
  const first = await repo.readSignal();
  await repo.applySync(documents.map((after) => ({ before: null, after })), { operationId: 'account-edit', kind: 'adjust' });
  const second = await repo.readSignal();
  assert.deepEqual(Object.keys(second.versions).sort(), Object.keys(first.versions).sort());
  assert.equal(second.versions.settings, first.versions.settings + 1);
  assert.equal(second.versions.menuEntries, first.versions.menuEntries);
  assert.deepEqual((await repo.readSyncChanges('nutritionGoals')).documents[0].record.data, goals);
  assert.equal((await repo.readSyncChanges('menuEntries')).documents[0].record.data.servings, entry.servings);
  await assertFails(getDoc(path(user('bob'), 'alice', 'nutritionGoals', 'main')));
  await assertFails(getDoc(path(env.unauthenticatedContext().firestore(), 'alice', 'nutritionGoals', 'main')));
  await assertFails(setDoc(path(db, 'alice', 'nutritionGoals', 'another'), envelope(goals)));
  await assertFails(setDoc(path(user('bob'), 'bob', 'nutritionGoals', 'main'), envelope({ ...goals, kcal: -1 })));
  await assertFails(setDoc(path(user('bob'), 'bob', 'appPreferences', 'main'), envelope({ ...app, extra: true })));
});

test('merges first account preference writes from independent devices without a manual conflict', async () => {
  const first = repository(user('alice'));
  const second = repository(user('alice'));
  const defaults = { systemTheme: false, recommendations: true, avatar: 'provider' };
  const preference = (data) => ({ collection: 'appPreferences', id: 'main', data: { ...defaults, ...data } });
  await Promise.all([
    first.applySync([{ before: null, after: preference({ systemTheme: true }) }], { operationId: 'theme-first', kind: 'adjust' }),
    second.applySync([{ before: null, after: preference({ recommendations: false }) }], { operationId: 'recommendations-first', kind: 'adjust' }),
  ]);
  const saved = await first.get('appPreferences', 'main');
  assert.deepEqual(saved.data, preference({ systemTheme: true, recommendations: false }).data);
  assert.equal(saved.revision, 2);
});

test('returns separate record conflicts and applies choices only to the disputed fields', async () => {
  const first = repository(user('alice'));
  const second = repository(user('alice'));
  const profile = (displayName) => ({ collection: 'profiles', id: 'main', data: { displayName } });
  const display = (data) => ({ collection: 'settings', id: 'main', data: { ...settings, ...data } });
  const budget = (data) => ({ collection: 'shoppingPreferences', id: 'main', data: {
    budget: 3500, store: null, mode: null, priorities: [], ...data,
  } });
  const defaults = [profile('Original'), display({}), budget({})];
  const remote = [profile('Cloud name'), display({ language: 'en' }), budget({ budget: 3100, mode: 'variety' })];
  const local = [profile('Device name'), display({ theme: 'dark' }), budget({ budget: 2800, store: 'silpo' })];
  const changes = (before, after) => after.map((row, index) => ({ before: before[index] ?? null, after: row }));
  const apply = (repo, changes, operationId, resolutions) => repo.applySync(changes, { operationId, kind: 'adjust', resolutions });
  await apply(first, changes([], defaults), 'create');
  await apply(second, changes(defaults, remote), 'remote');
  const resolutions = {};
  await assert.rejects(apply(first, changes(defaults, local), 'local'), (error) => {
    assert.equal(error.code, 'conflict');
    assert.deepEqual(error.records.map(({ key, fields }) => [key, fields]),
      [['profiles/main', ['displayName']], ['shoppingPreferences/main', ['budget']]]);
    for (const { key, cloud, fields, updatedAt } of error.records) {
      assert.ok(Number.isFinite(Date.parse(updatedAt)));
      resolutions[key] = { choice: key.startsWith('profiles') ? 'local' : 'cloud', cloud, fields };
    }
    return true;
  });
  await apply(first, changes(defaults, local), 'local', { 'profiles/main': resolutions['profiles/main'] }).then(
    () => assert.fail('The remaining budget conflict must be reviewed'), (error) => assert.equal(error.records[0].key, 'shoppingPreferences/main'));
  await apply(first, changes(defaults, local), 'local', resolutions);
  assert.equal((await first.get('profiles', 'main')).data.displayName, 'Device name');
  assert.deepEqual((await first.get('settings', 'main')).data, display({ language: 'en', theme: 'dark' }).data);
  assert.deepEqual((await first.get('shoppingPreferences', 'main')).data, budget({ budget: 3100, mode: 'variety', store: 'silpo' }).data);
});

test('recognizes its own inventory receipt after another device edits the same product and ignores unrelated revisions', async () => {
  const first = repository(user('alice'));
  const second = repository(user('alice'));
  const update = (quantity) => ({ collection: 'pantry', id: 'potato', data: {
    present: true, quantity, unit: 'g', lastOperationId: '0'.repeat(64),
  } });
  const add = { kind: 'adjust', operationId: 'stock-begin' };
  await first.applySync([{ before: null, after: update(500) }], add);
  const signal = await first.readSignal();
  await second.applySync([{ before: null, after: { collection: 'profiles', id: 'main', data: { displayName: 'New name' } } }],
    { kind: 'adjust', operationId: 'profile' });
  const take = [{ before: update(500), after: update(300) }];
  const options = { operationId: 'scoped-cook', kind: 'cook', strictVersions: { cookingHistory: signal.versions.cookingHistory } };
  await first.applySync(take, options);
  await second.applySync([{ before: update(300), after: update(650) }], { kind: 'adjust', operationId: 'new-stock' });
  await first.applySync(take, options);
  assert.equal((await first.get('pantry', 'potato')).data.quantity, 650);
  assert.equal((await first.list('inventoryOperations')).records.length, 3);
});

test('a stale edit or creation cannot restore deleted pantry stock, while intentional re-add can', async () => {
  const first = repository(user('alice'));
  const second = repository(user('alice'));
  const saved = { collection: 'pantry', id: 'potato', data: {
    present: true, unit: 'g', quantity: 400, lastOperationId: '0'.repeat(64),
  } };
  const changed = { ...saved, data: { ...saved.data, quantity: 650 } };
  await first.applySync([{ before: null, after: saved }], { operationId: 'stock-in', kind: 'adjust' });
  await first.applySync([{ before: saved, after: null }], { operationId: 'stock-out', kind: 'adjust' });
  const archived = await second.get('pantry', 'potato');
  const conflict = (error) => error.code === 'conflict' && error.records[0].canKeepLocal === false;
  await assert.rejects(second.applySync([{ before: saved, after: changed }], { operationId: 'stale-edit', kind: 'adjust' }), conflict);
  await assert.rejects(second.applySync([{ before: null, after: changed }], { operationId: 'stale-add', kind: 'adjust' }), conflict);
  await second.applySync([{ before: null, after: changed }], { operationId: 'intentional-add', kind: 'adjust',
    stockRestores: { potato: archived.revision } });
  assert.equal((await first.get('pantry', 'potato')).data.quantity, 650);
});

test('acknowledges a claimed pre-PR-39 receipt after stock changes again without rewriting either record', async () => {
  const repo = repository(user('alice'));
  const row = (quantity) => ({ collection: 'pantry', id: 'potato', data: {
    present: true, quantity, unit: 'g', lastOperationId: '0'.repeat(64),
  } });
  const apply = (before, after, operationId) => repo.applySync([{ before, after }], { kind: 'adjust', operationId });
  await apply(null, row(500), 'initial');
  // The old sync worker used the revision-based fingerprint also used by commitInventory.
  const old = command('old-retry:0', [stock('potato', 300, 1)], 'adjust');
  const { id } = await repo.commitInventory(old);
  await apply(row(300), row(500), 'later-edit');
  const before = await repo.get('pantry', 'potato');
  const receipt = await repo.get('inventoryOperations', id);
  const signal = await repo.readSignal();

  const changes = [{ before: row(500), after: row(300) }];
  const options = { kind: 'adjust', operationId: 'old-retry' };
  await assert.rejects(repo.applySync(changes, options), failure('operation-collision'));
  assert.equal(await repo.applySync(changes, { ...options, claimedBeforeReceiptUpgrade: true }), signal.revision);
  assert.equal(await repo.applySync(changes, { ...options, claimedBeforeReceiptUpgrade: true }), signal.revision);
  assert.deepEqual(await repo.get('pantry', 'potato'), before);
  assert.deepEqual(await repo.get('inventoryOperations', id), receipt);
  assert.deepEqual(await repo.readSignal(), signal);
});

test('keeps mismatched or incomplete legacy receipt groups in review without applying the uncertain transaction', async () => {
  const { pantryItemIds } = await import('../../src/lib/inventoryTransactions.ts');
  const { STOCK_BATCH_LIMIT } = await import('../../src/lib/firebase/userSchema.ts');
  const repo = repository(user('alice'));
  const row = (id) => ({ collection: 'pantry', id, data: { present: true, quantity: 300, unit: 'g', lastOperationId: '0'.repeat(64) } });
  const { id } = await repo.commitInventory(command('legacy-partial:0', [stock('potato', 300)], 'adjust'));
  const signal = await repo.readSignal();
  const options = { kind: 'adjust', operationId: 'legacy-partial', claimedBeforeReceiptUpgrade: true };
  await assert.rejects(repo.applySync([{ before: null, after: row('carrot') }], options), failure('operation-collision'));
  const group = ['potato', ...[...pantryItemIds].filter((value) => value !== 'potato').slice(0, STOCK_BATCH_LIMIT)]
    .map((ingredient) => ({ before: null, after: row(ingredient) }));
  await assert.rejects(repo.applySync(group, options), failure('operation-collision'));
  assert.equal((await repo.list('inventoryOperations')).records.length, 1);
  assert.equal((await repo.list('pantry')).records.length, 1);
  assert.equal((await repo.get('inventoryOperations', id)).revision, 1);
  assert.deepEqual(await repo.readSignal(), signal);
});

test('replays prior-version cooking and purchase confirmations before checking outdated dependency revisions', async () => {
  const row = (quantity) => ({ collection: 'pantry', id: 'potato', data: {
    present: true, quantity, unit: 'g', lastOperationId: '0'.repeat(64),
  } });
  for (const [kind, amount] of [['cook', 300], ['purchase', 700]]) {
    const uid = `legacy-${kind}`;
    const repo = repository(user(uid), uid);
    await repo.applySync([{ before: null, after: row(500) }], { kind: 'adjust', operationId: 'initial' });
    const { revision } = await repo.readSignal();
    const { id } = await repo.commitInventory(command('action:0', [stock('potato', amount, 1)], kind));
    await repo.applySync([{ before: row(amount), after: row(600) }], { kind: 'adjust', operationId: 'later-stock' });
    const confirmed = await repo.get('inventoryOperations', id);
    const options = { kind, operationId: 'action', strictRevision: revision, claimedBeforeReceiptUpgrade: true };
    await repo.applySync([{ before: row(500), after: row(amount) }], options);
    assert.equal((await repo.get('pantry', 'potato')).data.quantity, 600);
    assert.deepEqual(await repo.get('inventoryOperations', id), confirmed);
  }
});

test('isolates recommendation preferences and merges independently hidden recipes without adding a signal field', async () => {
  const first = repository(user('alice'));
  const second = repository(user('alice'));
  const defaults = { hidden: [], learnAfter: null, dishBudget: null, dishTypes: [] };
  const record = (fields) => ({ collection: 'recommendationPreferences', id: 'main', data: { ...defaults, ...fields } });
  const changes = (after, before = null) => [{ before, after }];
  const firstHidden = record({ hidden: ['vegetable-ragout'] });
  const secondHidden = record({ hidden: ['borscht'], dishBudget: 120 });
  await Promise.all([
    first.applySync(changes(firstHidden), { operationId: 'hide-first', kind: 'adjust' }),
    second.applySync(changes(secondHidden), { operationId: 'hide-second', kind: 'adjust' }),
  ]);
  const saved = await first.get('recommendationPreferences', 'main');
  assert.deepEqual([...saved.data.hidden].sort(), ['borscht', 'vegetable-ragout']);
  assert.equal(saved.data.dishBudget, 120);
  assert.ok(!Object.hasOwn((await first.readSignal()).versions, 'recommendationPreferences'));
  await assertFails(getDoc(path(user('bob'), 'alice', 'recommendationPreferences', 'main')));
  await assertFails(getDoc(path(env.unauthenticatedContext().firestore(), 'alice', 'recommendationPreferences', 'main')));
  await assertFails(setDoc(path(user('alice'), 'alice', 'recommendationPreferences', 'other'), envelope(defaults)));
  await assertFails(setDoc(path(user('alice'), 'alice', 'recommendationPreferences', 'main'), envelope({ ...defaults, dishTypes: ['unknown'] })));
  await assertFails(setDoc(path(user('alice'), 'alice', 'recommendationPreferences', 'main'), envelope({ ...defaults, hidden: Array(25).fill('same') })));
  const reset = record({ dishBudget: 120, learnAfter: '2026-12-09T09:00:00.000Z' });
  await second.applySync(changes(reset, record(saved.data)), { operationId: 'reset-recommendations', kind: 'adjust' });
  assert.deepEqual((await first.get('recommendationPreferences', 'main')).data, reset.data);
});

test('assistant quota is server-only even when the browser knows the precise document path', async () => {
  const client = createQuotaFirestore(assistantQuotaEnv);
  assert.ok(client);
  const { db } = client;
  const quota = openFirestoreQuota(db);
  const uid = 'assistant-verified';
  const owner = quotaOwner(uid);
  try {
    const lease = await quota.acquire(uid);
    assert.equal(lease.error, undefined);
    await lease.release();
    const service = db.collection(quotaCollection).doc('service');
    const userId = 'user-' + owner;
    const stored = (await service.get()).data();
    assert.deepEqual(Object.keys(stored).sort(), ['count', 'day', 'leases']);
    assert.equal(stored.count, 1);
    assert.deepEqual(stored.leases, []);
    const userData = (await db.collection(quotaCollection).doc(userId).get()).data();
    assert.deepEqual(Object.keys(userData).sort(), ['count', 'day', 'last']);
    assert.equal(JSON.stringify({ stored, userData }).includes(uid), false);

    for (const context of [quotaEnv.unauthenticatedContext(), quotaEnv.authenticatedContext(uid, { email_verified: true, admin: true })]) {
      const client = context.firestore();
      for (const id of ['service', userId]) {
        const ref = doc(client, quotaCollection, id);
        await assertFails(getDoc(ref));
        await assertFails(updateDoc(ref, { count: 0 }));
        await assertFails(deleteDoc(ref));
      }
      await assertFails(setDoc(doc(client, quotaCollection, 'fake-user'), { count: 0 }));
      await assertFails(getDocs(query(collection(client, quotaCollection), limit(2))));
    }
    assert.equal((await service.get()).data().count, 1);
    const main = createRestFirestore({ projectId, emulator: true });
    try {
      const [globalDoc, userDoc] = await main.getAll(main.doc(quotaCollection + '/service'), main.doc(quotaCollection + '/' + userId));
      assert.equal(globalDoc.exists, false);
      assert.equal(userDoc.exists, false);
    } finally { await main.terminate(); }
  } finally { await quota.close(); }
});

test('independent server processes share the global count and persist reservations after exit', async () => {
  const now = Date.parse('2026-12-10T15:00:00Z');
  const limits = { ...freeLimits, service: 2 };
  const attempts = await Promise.all([
    acquireInWorker('session-uid', now, limits), acquireInWorker('session-uid', now, limits),
  ]);
  assert.equal(attempts.filter((result) => result.admitted).length, 1);
  assert.equal(attempts.filter(({ error }) => error === 'rate').length, 1);
  assert.deepEqual(await acquireInWorker('session-uid', now + 5001, limits), { error: 'rate' });
  const remaining = await Promise.all([
    acquireInWorker('another-user', now + 5001, limits), acquireInWorker('third-user', now + 5001, limits),
  ]);
  assert.equal(remaining.filter((result) => result.admitted).length, 1);
  assert.equal(remaining.filter(({ error }) => error === 'quota').length, 1);
  assert.deepEqual(await acquireInWorker('new-process', now + 70_000, limits), { error: 'quota' });
});

test('Firestore quota enforces UTC windows, cooldown, global concurrency, and fenced release', async () => {
  const start = Date.parse('2026-12-10T23:59:58Z');
  let now = start;
  const client = createQuotaFirestore(assistantQuotaEnv);
  assert.ok(client);
  const { db } = client;
  const quota = openFirestoreQuota(db, { ...freeLimits, perUser: 2, parallel: 1 }, () => now);
  try {
    const first = await quota.acquire('alice');
    assert.equal(first.error, undefined);
    now = start + 3000;
    assert.equal((await quota.acquire('bob')).error, 'rate', 'a lease remains active across midnight');
    await first.release();
    assert.equal((await quota.acquire('alice')).error, 'rate', 'cooldown remains active across midnight');
    now = start + 5000;
    const second = await quota.acquire('alice');
    assert.equal(second.error, undefined);
    await first.release();
    assert.equal((await quota.acquire('bob')).error, 'rate', 'an old release cannot free a new lease');
    now += 65_001;
    const third = await quota.acquire('alice');
    assert.equal(third.error, undefined, 'an abandoned lease expires');
    await third.release();
    now += 6000;
    assert.equal((await quota.acquire('alice')).error, 'quota');
    now = start + 600;
    assert.equal((await quota.acquire('alice')).error, 'quota', 'a backward clock cannot reset usage');
    await second.release();
  } finally { await quota.close(); }
});

test('backend selection rejects an emulator endpoint for production and a mismatched Firebase project', () => {
  assert.equal(createQuotaFirestore({ ...assistantQuotaEnv, NODE_ENV: 'production' }), undefined);
  assert.equal(createQuotaFirestore({ ...assistantQuotaEnv, ASSISTANT_QUOTA_PROJECT_ID: 'demo-smakota' }), undefined);
  assert.equal(createQuotaFirestore({ ...assistantQuotaEnv, ASSISTANT_AUTH_EMULATOR: '0' }), undefined);
  assert.equal(createQuotaFirestore({ ...assistantQuotaEnv, ASSISTANT_QUOTA_PROJECT_ID: '' }), undefined);
  assert.equal(createQuotaFirestore({ ...assistantQuotaEnv, ASSISTANT_AUTH_PROJECT_ID: 'demo-smakota-quota' }), undefined);
  assert.equal(createQuotaFirestore({ ...assistantQuotaEnv, ASSISTANT_QUOTA_BACKEND: 'sqlite' }), undefined);
});

test('the HTTP route selects Firestore and cannot reset usage by changing body identity', async () => {
  let modelCalls = 0;
  const config = { NODE_ENV: 'test', ASSISTANT_AUTH_EMULATOR: '1', ASSISTANT_ENABLED: '1',
    ASSISTANT_RUN_DIAGNOSTICS: '0', ASSISTANT_USER_DAILY: '1' };
  const { createAssistantApp } = await import('../../server/assistant.ts');
  const { app, close } = createAssistantApp(config, {
    verify: async (token) => token === 'signed-test-identity-eeee' ? 'server-verified-patron' : null,
    generate: async () => { modelCalls++; return { answer: 'Try this dish.', recipeIds: [] }; },
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/api/assistant';
    const send = (token, uid) => fetch(url, { method: 'POST', headers: {
      'content-type': 'application/json', authorization: 'Bearer ' + token,
    }, body: JSON.stringify({ message: 'Ideas', language: 'en', intent: 'ideas', uid }) });
    const unauthorized = await send('unknown-and-invalid-test-token', 'someone');
    assert.equal(unauthorized.status, 401);
    const accepted = await send('signed-test-identity-eeee', 'not-the-verified-uid');
    assert.equal(accepted.status, 200, await accepted.clone().text());
    const rejected = await send('signed-test-identity-eeee', 'new-body-identity');
    assert.equal(rejected.status, 429);
    // Only the error word and the request id (equal to X-Request-Id) are returned.
    assert.deepEqual(await rejected.json(), { error: 'quota', requestId: rejected.headers.get('x-request-id') });
    assert.match(rejected.headers.get('x-request-id') ?? '', /^[0-9a-f]{12}$/);
    assert.equal(modelCalls, 1);
  } finally { await new Promise((resolve) => server.close(resolve)); close(); }
});

test('minimal configuration diagnoses the isolated quota database with gRPC and REST without leaving documents', async () => {
  for (const transport of ['grpc', 'rest']) {
    const config = { NODE_ENV: 'test', ASSISTANT_AUTH_EMULATOR: '1', GEMINI_API_KEY: 'fixture',
      VITE_FIREBASE_API_KEY: 'AIza' + 'x'.repeat(35), VITE_FIREBASE_PROJECT_ID: projectId,
      ...(transport === 'rest' && { ASSISTANT_FIRESTORE_TRANSPORT: transport }) };
    const events = [];
    const result = await runAssistantDiagnostics(config, { emit: (event) => events.push(event) });
    assert.equal(result.ready, true, JSON.stringify(events));
    assert.equal(events[0].authKeySource, 'VITE_FIREBASE_API_KEY');
    assert.equal(events[0].sources.ASSISTANT_QUOTA_PROJECT_ID, 'default');
    assert.equal(events.find(({ stage }) => stage === 'adc_access_token').code, 'EMULATOR');
    assert.equal(events.find(({ stage }) => stage === 'firestore_api').status, 'ok');
    assert.equal(events.find(({ stage }) => stage === 'transaction').status, 'ok');
    assert.equal(events.find(({ stage }) => stage === 'document_delete').status, 'ok');
    const client = createQuotaFirestore(config);
    assert.ok(client);
    let quota;
    try {
      assert.equal((await client.db.collection(quotaCollection).get()).size, 0);
      if (transport === 'rest') {
        quota = openFirestoreQuota(client.db);
        const reservation = await quota.acquire('rest-quota-test');
        assert.equal(reservation.error, undefined);
        assert.equal((await quota.acquire('rest-quota-test')).error, 'rate');
        await reservation.release();
        const record = await client.db.collection(quotaCollection).doc('service').get();
        assert.equal(record.data().count, 1);
        assert.deepEqual(record.data().leases, []);
      }
    } finally { await (quota ? quota.close() : client.db.terminate()); }
  }
});

test('quota retention removes only inactive hashed-counter documents on UTC rollover', async () => {
  const client = createQuotaFirestore(assistantQuotaEnv);
  assert.ok(client);
  const now = Date.parse('2026-12-10T10:00:00Z');
  const dayMs = 86_400_000;
  const today = Math.floor(now / dayMs);
  const collection = client.db.collection(quotaCollection);
  const active = collection.doc('user-' + quotaOwner('active'));
  const stale = collection.doc('user-' + quotaOwner('stale'));
  const other = collection.doc('unexpected');
  const quota = openFirestoreQuota(client.db, freeLimits, () => now);
  try {
    await Promise.all([
      collection.doc('service').set({ day: today - 1, count: 3, leases: [] }),
      stale.set({ day: today - 31, count: 1, last: now - 31 * dayMs }),
      active.set({ day: today - 1, count: 3, last: now - dayMs }),
      other.set({ day: today - 31, count: 99, last: now - 31 * dayMs }),
    ]);
    const admitted = await quota.acquire('newcomer');
    assert.equal(admitted.error, undefined);
    await admitted.release();
    let records;
    for (let i = 0; i < 25; i++) {
      records = await client.db.getAll(stale, active, other, collection.doc('service'));
      if (!records[0].exists) break;
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    assert.equal(records[0].exists, false);
    assert.equal(records[1].data().count, 3);
    assert.equal(records[2].exists, true);
    assert.equal(records[3].data().count, 1);
  } finally { await quota.close(); }
});

test('rechecks an expiry edit from another device before committing a cooking deduction', async () => {
  const first = repository(user('alice'));
  const second = repository(user('alice'));
  const row = { collection: 'pantry', id: 'milk', data: {
    present: true, quantity: 500, unit: 'ml', lastOperationId: '0'.repeat(64),
  } };
  const dates = { collection: 'pantryDetails', id: 'milk', data: {
    ingredientId: 'milk', name: null, quantity: null, unit: null, expiresOn: '2026-12-30', openedOn: null,
  } };
  await first.applySync([{ before: null, after: row }, { before: null, after: dates }], { kind: 'adjust', operationId: 'milk-in' });
  const signal = await first.readSignal();
  await second.applySync([{ before: dates, after: { ...dates, data: { ...dates.data, expiresOn: '2026-12-12' } } }],
    { kind: 'adjust', operationId: 'expiry-corrected' });

  const take = [{ before: row, after: { ...row, data: { ...row.data, quantity: 400 } } }];
  await assert.rejects(first.applySync(take, {
    kind: 'cook', operationId: 'before-expiry-correction',
    strictVersions: { pantry: signal.versions.pantry, pantryDetails: signal.versions.pantryDetails },
  }), (error) => error.code === 'review-required');
  assert.equal((await first.get('pantry', 'milk')).data.quantity, 500);
  assert.equal((await first.list('inventoryOperations')).records.length, 1);
});

test('resumes pantry migration and guards revisioned lots, receipts, tombstones and UID boundaries', async () => {
  const alice = user('alice');
  const bob = user('bob');
  const a = repository(alice);
  const b = repository(user('alice'));
  const old = { collection: 'pantry', id: 'milk', data: {
    present: true, quantity: 500, unit: 'ml', lastOperationId: '0'.repeat(64),
  } };
  const dates = { collection: 'pantryDetails', id: 'milk', data: {
    ingredientId: 'milk', name: null, quantity: null, unit: null, expiresOn: '2026-12-13', openedOn: null,
  } };
  const lot = { collection: 'pantryLots', id: 'legacy-ingredient-milk', data: {
    ingredientId: 'milk', name: null, customProductId: null, quantity: 500, unit: 'ml', expiresOn: dates.data.expiresOn,
    openedOn: null, acquiredOn: null, createdAt: null, updatedAt: null, note: null, depleted: false,
  } };
  const apply = (repo, operationId, changes, opts = {}) => repo.applySync(changes, { kind: 'adjust', operationId, ...opts });
  await apply(a, 'old', [{ before: null, after: old }, { before: null, after: dates }]);
  const source = await a.readSignal();
  const marker = { collection: 'pantryMigration', id: 'main', data: { complete: false,
    count: 1, fingerprint: 'f'.repeat(64), stockVersion: source.versions.pantry, detailsVersion: source.versions.pantryDetails,
  } };
  await assertFails(setDoc(path(alice, 'alice', 'pantryLots', 'bad'), envelope(lot.data)));
  await apply(a, 'freeze', [{ before: null, after: marker }], { pantryMigration: true });
  await assert.rejects(apply(b, 'stale-old-stock', [{ before: old, after: { ...old, data: { ...old.data, quantity: 700 } } }]),
    failure('permission-denied'));
  await assert.rejects(apply(b, 'stale-dates', [{ before: dates, after: { ...dates, data: { ...dates.data, expiresOn: '2026-12-19' } } }]),
    failure('permission-denied'));
  assert.equal((await b.get('pantryMigration', 'main')).data.complete, false);
  const upload = [{ before: null, after: lot }];
  await apply(b, 'resume', upload, { pantryMigration: true });
  await apply(a, 'resume-again', upload, { pantryMigration: true });
  await apply(a, 'finalize', [{ before: marker, after: { ...marker, data: { ...marker.data, complete: true } } }], { pantryMigration: true });
  const newLot = { ...lot, id: 'purchase-' + 'b'.repeat(64), data: { ...lot.data, quantity: 1000, expiresOn: '2026-12-30' } };
  const transfer = [{ before: null, after: newLot }];
  await apply(a, 'transfer', transfer, { kind: 'purchase' });
  const firstChanged = { ...lot, data: { ...lot.data, quantity: 450 } };
  const secondChanged = { ...newLot, data: { ...newLot.data, openedOn: '2026-12-14' } };
  await Promise.all([
    apply(a, 'first-edit', [{ before: lot, after: firstChanged }]),
    apply(b, 'other-lot', [{ before: newLot, after: secondChanged }]),
  ]);
  await apply(a, 'transfer', transfer, { kind: 'purchase' });
  await apply(b, 'other-device-transfer', [{ before: null, after: { ...newLot, data: { ...newLot.data, updatedAt: '2026-12-14T12:00:00.000Z' } } }],
    { kind: 'purchase' });
  assert.equal((await a.get('pantryLots', newLot.id)).data.openedOn, '2026-12-14');
  await assert.rejects(apply(b, 'conflicting-edit', [{ before: lot, after: { ...lot, data: { ...lot.data, quantity: 325 } } }]),
    failure('conflict'));
  await apply(a, 'delete', [{ before: firstChanged, after: null }]);
  await assert.rejects(apply(b, 'after-delete', [{ before: firstChanged, after: lot }]), failure('conflict'));
  assert.equal((await b.get('pantryLots', lot.id)).deleted, true);
  assert.equal((await b.get('pantry', 'milk')).data.quantity, 500);
  await assertFails(getDoc(path(bob, 'alice', 'pantryLots', newLot.id)));
  await assertFails(getDoc(path(bob, 'alice', 'pantryMigration', 'main')));
});

test('actual prices and purchase history are owner-only, validated and synced through the shopping signal', async () => {
  const first = repository(user('alice'));
  const second = repository(user('alice'));
  const tripId = 'f'.repeat(64);
  const price = { source: 'custom', localId: 'soap', checkToken: 'check-1', basis: 'pack', priceKopecks: 2500, totalKopecks: 5000 };
  const trip = { completedAt: '2026-12-12T09:30:00.000Z', purchasedOn: '2026-12-12', store: 'silpo', itemCount: 1 };
  const item = { tripId, position: 0, source: 'store', pantryId: 'rice', name: 'Рис', category: 'Бакалія та крупи', packages: 2,
    amount: 1000, unit: 'g', totalKopecks: null, transferred: true };
  const before = (await first.readSignal())?.versions.shoppingItems ?? 0;
  await first.applySync([
    { before: null, after: { collection: 'shoppingPurchases', id: 'price-soap', data: price } },
    { before: null, after: { collection: 'shoppingTrips', id: tripId, data: trip } },
    { before: null, after: { collection: 'shoppingTripItems', id: 'trip-item-0', data: item } },
  ], { operationId: 'finish-trip', kind: 'adjust' });
  const signal = await second.readSignal();
  assert.ok(signal.versions.shoppingItems > before, 'another device sees the shopping signal advance');
  assert.ok(!Object.hasOwn(signal.versions, 'shoppingTrips'), 'the signal document keeps its shape for older clients');
  assert.deepEqual((await second.get('shoppingTrips', tripId)).data, trip);
  assert.equal((await second.get('shoppingPurchases', 'price-soap')).data.totalKopecks, 5000);

  const alice = user('alice');
  for (const db of [user('bob'), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(path(db, 'alice', 'shoppingPurchases', 'price-soap')));
    await assertFails(getDoc(path(db, 'alice', 'shoppingTrips', tripId)));
    await assertFails(getDocs(query(collection(db, 'users/alice/shoppingTripItems'), limit(2))));
    await assertFails(setDoc(path(db, 'alice', 'shoppingPurchases', 'other'), envelope(price)));
  }
  await assertFails(setDoc(path(alice, 'alice', 'shoppingPurchases', 'negative'), envelope({ ...price, totalKopecks: -1 })));
  await assertFails(setDoc(path(alice, 'alice', 'shoppingPurchases', 'fractional'), envelope({ ...price, priceKopecks: 10.5 })));
  await assertFails(setDoc(path(alice, 'alice', 'shoppingPurchases', 'basis'), envelope({ ...price, basis: 'box' })));
  await assertFails(setDoc(path(alice, 'alice', 'shoppingPurchases', 'extra'), envelope({ ...price, confirmed: true })));
  await assertFails(setDoc(path(alice, 'alice', 'shoppingTrips', 'not-a-digest'), envelope(trip)));
  await assertFails(setDoc(path(alice, 'alice', 'shoppingTrips', 'e'.repeat(64)), envelope({ ...trip, itemCount: 0 })));
  await assertFails(setDoc(path(alice, 'alice', 'shoppingTripItems', 'half-amount'), envelope({ ...item, unit: null })));
  await assertFails(setDoc(path(alice, 'alice', 'shoppingTripItems', 'unknown-store'), envelope({ ...item, source: 'receipt' })));
  await assertSucceeds(setDoc(path(alice, 'alice', 'shoppingTripItems', 'unknown-price'), envelope({ ...item, totalKopecks: null, amount: null, unit: null })));
});

test('prepared dishes and their uses are owner-only, validated and synced through the cooking signal', async () => {
  const first = repository(user('alice'));
  const second = repository(user('alice'));
  const dishId = '00000000-0000-4000-8000-000000000001';
  const dish = { recipeId: 'potato-soup', name: null, servings: 4, cookedOn: '2026-12-14', expiresOn: null, storage: 'fridge',
    cookingId: 'cook-1', createdAt: '2026-12-14T10:00:00.000Z', updatedAt: '2026-12-14T10:00:00.000Z' };
  const use = { dishId, servings: 1, kind: 'eaten', at: '2026-12-14T12:00:00.000Z', week: '2026-12-14', entryId: 'meal-1', reversed: false };
  const before = (await first.readSignal())?.versions.cookingHistory ?? 0;
  await first.applySync([
    { before: null, after: { collection: 'preparedDishes', id: dishId, data: dish } },
    { before: null, after: { collection: 'preparedDishUses', id: 'use-1', data: use } },
  ], { operationId: 'keep-leftovers', kind: 'adjust' });
  const signal = await second.readSignal();
  assert.ok(signal.versions.cookingHistory > before, 'another device sees the cooking signal advance');
  assert.ok(!Object.hasOwn(signal.versions, 'preparedDishes'), 'the signal document keeps its shape for older clients');
  assert.deepEqual((await second.get('preparedDishes', dishId)).data, dish);
  // A second device records its own use as a separate document: concurrent uses merge instead of overwriting.
  await second.applySync([{ before: null, after: { collection: 'preparedDishUses', id: 'use-2', data: { ...use, entryId: null, week: null, kind: 'discarded' } } }],
    { operationId: 'other-device-use', kind: 'adjust' });
  assert.equal((await first.get('preparedDishUses', 'use-1')).data.kind, 'eaten');
  assert.equal((await first.get('preparedDishUses', 'use-2')).data.kind, 'discarded');

  const alice = user('alice');
  for (const db of [user('bob'), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(path(db, 'alice', 'preparedDishes', dishId)));
    await assertFails(getDocs(query(collection(db, 'users/alice/preparedDishUses'), limit(2))));
    await assertFails(setDoc(path(db, 'alice', 'preparedDishes', 'other'), envelope(dish)));
  }
  await assertFails(setDoc(path(alice, 'alice', 'preparedDishes', 'nameless'), envelope({ ...dish, recipeId: null })));
  await assertFails(setDoc(path(alice, 'alice', 'preparedDishes', 'date-order'), envelope({ ...dish, expiresOn: '2026-12-01' })));
  await assertFails(setDoc(path(alice, 'alice', 'preparedDishes', 'storage'), envelope({ ...dish, storage: 'pantry' })));
  await assertFails(setDoc(path(alice, 'alice', 'preparedDishes', 'zero'), envelope({ ...dish, servings: 0 })));
  await assertFails(setDoc(path(alice, 'alice', 'preparedDishes', 'extra'), envelope({ ...dish, ingredients: [] })));
  await assertFails(setDoc(path(alice, 'alice', 'preparedDishUses', 'half-link'), envelope({ ...use, entryId: null })));
  await assertFails(setDoc(path(alice, 'alice', 'preparedDishUses', 'kind'), envelope({ ...use, kind: 'sold' })));
  await assertSucceeds(setDoc(path(alice, 'alice', 'preparedDishes', 'manual'), envelope({ ...dish, recipeId: null, name: 'Вареники', storage: 'freezer', expiresOn: '2027-01-14' })));
  await assertSucceeds(setDoc(path(alice, 'alice', 'preparedDishUses', 'unlinked'), envelope({ ...use, week: null, entryId: null })));
});

test('cookbook records are UID-scoped, bounded, and use the existing collections sync signal', async () => {
  const alice = user('alice');
  const bob = user('bob');
  const guest = env.unauthenticatedContext().firestore();
  const id = 'own-family';
  const aliceRecipe = path(alice, 'alice', 'personalRecipes', id);
  const content = JSON.stringify({ kind: 'own', recipe: { title: 'Family recipe', description: '', meal: 'dinner',
    dishType: 'main', servings: 2, prepMinutes: 5, cookMinutes: null, difficulty: 'easy',
    ingredients: [{ name: 'Potatoes', ingredientId: 'potato', amount: { value: 300, unit: 'g' } }],
    steps: [{ stepNumber: '1', instruction: 'Prepare the potatoes.' }], appliances: [], sourceId: null, useSourceImage: false } });
  const recipe = { collection: 'personalRecipes', id, data: { archived: false, content } };
  const profile = { collection: 'recipeProfiles', id, data: { tags: ['Family'], rating: 5 } };
  const saved = { collection: 'savedRecipes', id: 'ukrainian-borscht', data: { recipeId: 'ukrainian-borscht', position: 0 } };
  const repo = repository(alice);
  await assertSucceeds(repo.applySync([recipe, profile, saved].map((after) => ({ before: null, after })), { operationId: 'book-create' }));
  assert.equal((await repo.readSignal()).versions.collections, 1);
  await assertSucceeds(getDoc(aliceRecipe));
  await assertSucceeds(getDocs(query(collection(alice, 'users/alice/personalRecipes'), limit(20))));
  await assertFails(getDocs(collection(alice, 'users/alice/personalRecipes')));
  await assertFails(getDoc(path(bob, 'alice', 'personalRecipes', id)));
  await assertFails(getDoc(path(guest, 'alice', 'recipeProfiles', id)));
  await assertFails(setDoc(path(bob, 'alice', 'personalRecipes', 'own-other'), envelope(recipe.data)));
  await assertFails(setDoc(path(alice, 'alice', 'personalRecipes', 'own-oversize'), envelope({ ...recipe.data, content: 'x'.repeat(48001) })));
  await assertFails(setDoc(path(alice, 'alice', 'recipeProfiles', 'own-invalid'), envelope({ rating: 6, tags: ['Family'] })));
  const archived = { ...recipe, data: { ...recipe.data, archived: true } };
  await assertSucceeds(repo.applySync([{ before: recipe, after: archived }], { operationId: 'book-archive' }));
  assert.equal((await repo.get('personalRecipes', id)).data.archived, true);
});
