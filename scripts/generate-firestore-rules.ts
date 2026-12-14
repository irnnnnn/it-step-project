import { readFileSync, writeFileSync } from 'node:fs';
import { MAX_BASE_QUANTITY } from '@/src/lib/domainValidation';
import { PAGE_LIMIT, STOCK_BATCH_LIMIT, SIGNAL_COLLECTIONS, isSingletonCollection, USER_SCHEMA_VERSION, userFields, type UserCollection } from '@/src/lib/firebase/userSchema';

const path = new URL('../firestore.rules', import.meta.url);
const crossChecks: Partial<Record<UserCollection, string>> = {
  cookingProgress: `d.localKey.matches('^smakota-cooking:.+$') && d.session.matches('^[{]"version":1,"data":[{].*[}][}]$')`,
  pantry: `((d.quantity == null && d.unit == null) || (d.present && d.quantity != null && d.unit != null
        && (!(d.unit in ['kg', 'l']) || d.quantity <= ${MAX_BASE_QUANTITY / 1000})))`,
  pantryLots: `((d.ingredientId == null) != (d.name == null)) && ((d.ingredientId == null) == (d.customProductId != null))
        && ((d.quantity == null && d.unit == null && !d.depleted) || (d.quantity != null && d.unit != null
        && (!(d.unit in ['kg', 'l']) || d.quantity <= ${MAX_BASE_QUANTITY / 1000})))`,
  cookingLotDeductions: `(!(d.stockUnit in ['kg', 'l']) || (d.quantity <= ${MAX_BASE_QUANTITY / 1000}
        && (d.remaining == null || d.remaining <= ${MAX_BASE_QUANTITY / 1000})))`,
  pantryDetails: `(d.ingredientId == null ? d.name != null : (d.ingredientId == id && d.name == null && d.quantity == null))
        && ((d.quantity == null && d.unit == null) || (d.quantity != null && d.unit != null
        && (!(d.unit in ['kg', 'l']) || d.quantity <= ${MAX_BASE_QUANTITY / 1000})))`,
  menuWeeks: 'd.week == id',
  shoppingLists: 'd.week == id',
  menuEntries: 'd.leftoverOf != d.entryId',
  favorites: 'd.recipeId == id',
  savedRecipes: 'd.recipeId == id',
  recipeNotes: 'd.recipeId == id',
  personalRecipes: `((id.matches('^own-.*') && d.content.matches('^[{]"kind":"own","recipe":[{].*[}][}]$'))
        || (id.matches('^ai-.*') && d.content.matches('^[{]"kind":"ai","recipe":[{].*[}][}]$')))`,
  recipeExclusions: 'd.recipeId == id',
  shoppingItems: `(d.amount == null) == (d.unit == null)
        && (d.source == 'custom' ? (d.week == null && d.pantryId == null && d.name != null && d.quantity is int && d.quantity > 0)
          : (d.pantryId != null && d.name == null && (d.source == 'store' || (d.week != null && d.checkToken != null))))`,
  cookingHistory: '(d.week == null) == (d.entryId == null)',
  shoppingTripItems: '(d.amount == null) == (d.unit == null)',
  preparedDishes: '(d.recipeId != null || d.name != null) && (d.expiresOn == null || d.expiresOn >= d.cookedOn)',
  preparedDishUses: '(d.week == null) == (d.entryId == null)',
  cookingDeductions: `((d.unit == 'g' && d.stockUnit in ['g', 'kg']) || (d.unit == 'ml' && d.stockUnit in ['ml', 'l'])
        || (d.unit == 'piece' && d.stockUnit == 'pcs'))`,
  substitutions: '(d.week == null) == (d.entryId == null) && (d.historyId == null || d.week == null)',
};

function keyCheck(collection: UserCollection) {
  if (isSingletonCollection(collection)) return "id == 'main'";
  if (collection === 'menuWeeks' || collection === 'shoppingLists') return 'weekKey(id)';
  if (collection === 'pantryLots') return 'lotId(id)';
  if (collection === 'personalRecipes') return "id.matches('^(own|ai)-[a-z0-9-]{1,100}$')";
  if (collection === 'inventoryOperations' || collection === 'cookingHistory' || collection === 'shoppingTrips' || collection === 'lotOperations' || collection === 'cookingLotDeductions') return 'digest(id)';
  return 'entityId(id)';
}

const collectionRules = (Object.keys(userFields) as UserCollection[]).map((name) => {
  const fields = Object.entries(userFields[name]);
  const predicate = ['d is map', `exact(d, ${JSON.stringify(fields.map(([key]) => key))})`,
    ...fields.map(([key, spec]) => `(${spec.rule(`d.${key}`)})`), ...(crossChecks[name] ? [crossChecks[name]] : [])].join('\n        && ');
  const writePredicate = `${keyCheck(name)} && valid(request.resource.data.data, id)`;
  const protectedWrite = name === 'pantryDetails' ? ' && !pantryLocked(uid)' : '';
  const writes = name === 'pantryMigration'
    ? `allow create: if owner(uid) && creating() && ${writePredicate} && !request.resource.data.deleted
          && !request.resource.data.data.complete && pantrySignalWritten(uid);
      allow update: if owner(uid) && updating() && ${writePredicate} && !request.resource.data.deleted
          && !resource.data.data.complete && request.resource.data.data.complete && pantrySignalWritten(uid)
          && request.resource.data.data.diff(resource.data.data).affectedKeys().hasOnly(['complete']);`
    : name === 'pantryLots'
    ? `allow create: if owner(uid) && creating() && ${writePredicate} && !request.resource.data.deleted && pantryLockedAfter(uid)
          && pantrySignalWritten(uid);
      allow update: if owner(uid) && updating() && ${writePredicate} && !resource.data.deleted && pantryReady(uid)
          && pantrySignalWritten(uid) && request.resource.data.data.ingredientId == resource.data.data.ingredientId
          && request.resource.data.data.customProductId == resource.data.data.customProductId
          && (!request.resource.data.deleted || request.resource.data.data == resource.data.data);`
    : name === 'cookingLotDeductions' || name === 'lotOperations'
    ? `allow create: if owner(uid) && creating() && ${writePredicate}
          && pantryReady(uid) && !request.resource.data.deleted && syncSignalWritten(uid);`
    : name === 'syncSignals'
    ? `allow create: if owner(uid) && creating() && ${writePredicate} && !request.resource.data.deleted;
      allow update: if owner(uid) && updating() && ${writePredicate} && !request.resource.data.deleted
          && ${SIGNAL_COLLECTIONS.map((key) => `request.resource.data.data.versions.${key} >= resource.data.data.versions.${key}`).join('\n          && ')};`
    : name === 'pantry'
    ? `allow create, update: if owner(uid) && ${writePredicate}
          && (resource == null ? creating() : updating())
          && !request.resource.data.deleted && !pantryLocked(uid) && stockReceipt(uid, id, request.resource.data.data.lastOperationId);`
    : name === 'inventoryOperations'
      ? `allow create: if owner(uid) && creating() && ${writePredicate} && !request.resource.data.deleted
          && allStockWritten(uid, id, request.resource.data.data.stockIds);`
      : `allow create: if owner(uid)${protectedWrite} && creating() && ${writePredicate} && !request.resource.data.deleted;
      allow update: if owner(uid)${protectedWrite} && updating() && ${writePredicate}
          && (!request.resource.data.deleted || request.resource.data.data == resource.data.data);`;
  return `    match /users/{uid}/${name}/{id} {
      function valid(d, id) {
        return ${predicate};
      }
      allow get: if owner(uid) && ${keyCheck(name)};${isSingletonCollection(name) ? '' : '\n      allow list: if owner(uid) && paged();'}
      ${writes}
    }`;
}).join('\n\n');

const rules = `// Generated by npm run firebase:rules:generate. Edit userSchema.ts and the rules generator.
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function owner(uid) {
      return request.auth != null && request.auth.uid == uid;
    }
    function paged() {
      return request.query.limit is int && request.query.limit > 0 && request.query.limit <= ${PAGE_LIMIT};
    }
    function exact(d, keys) {
      return d.keys().hasAll(keys) && d.keys().hasOnly(keys);
    }
    function entityId(v) {
      return v is string && v.matches('^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$');
    }
    function lotId(v) {
      return entityId(v) || (v is string && v.matches('^legacy-(ingredient|custom)-[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$'));
    }
    function pantryLocked(uid) {
      return exists(/databases/$(database)/documents/users/$(uid)/pantryMigration/main);
    }
    function pantryLockedAfter(uid) {
      return existsAfter(/databases/$(database)/documents/users/$(uid)/pantryMigration/main);
    }
    function pantryReady(uid) {
      return get(/databases/$(database)/documents/users/$(uid)/pantryMigration/main).data.data.complete == true;
    }
    function syncSignalWritten(uid) {
      return getAfter(/databases/$(database)/documents/users/$(uid)/syncSignals/main).data.updatedAt == request.time;
    }
    function pantrySignalWritten(uid) {
      let path = /databases/$(database)/documents/users/$(uid)/syncSignals/main;
      return syncSignalWritten(uid) && (exists(path)
        ? getAfter(path).data.data.versions.pantryDetails > get(path).data.data.versions.pantryDetails
        : getAfter(path).data.data.versions.pantryDetails > 0);
    }
    function digest(v) {
      return v is string && v.matches('^[a-f0-9]{64}$');
    }
    function weekKey(v) {
      return v is string && v.matches('^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');
    }
    function envelope(d) {
      return exact(d, ['schemaVersion', 'revision', 'createdAt', 'updatedAt', 'deleted', 'data'])
        && d.schemaVersion is int && d.schemaVersion == ${USER_SCHEMA_VERSION}
        && d.revision is int && d.revision >= 1 && d.revision <= 2147483647
        && d.createdAt is timestamp && d.updatedAt == request.time && d.deleted is bool;
    }
    function creating() {
      let d = request.resource.data;
      return envelope(d) && d.revision == 1 && d.createdAt == request.time;
    }
    function updating() {
      let d = request.resource.data;
      return envelope(d) && d.schemaVersion == resource.data.schemaVersion
        && d.revision == resource.data.revision + 1 && d.createdAt == resource.data.createdAt;
    }
    function stockReceipt(uid, ingredientId, operationId) {
      let operation = /databases/$(database)/documents/users/$(uid)/inventoryOperations/$(operationId);
      let receipt = getAfter(operation).data;
      return !exists(operation) && receipt.createdAt == request.time && ingredientId in receipt.data.stockIds;
    }
    function stockWasWritten(uid, operationId, ingredientId) {
      let saved = getAfter(/databases/$(database)/documents/users/$(uid)/pantry/$(ingredientId)).data;
      return saved.updatedAt == request.time && saved.data.lastOperationId == operationId;
    }
    function allStockWritten(uid, operationId, ids) {
      return ${Array.from({ length: STOCK_BATCH_LIMIT }, (_, i) =>
        `(ids.size() <= ${i} || stockWasWritten(uid, operationId, ids[${i}]))`).join('\n        && ')};
    }

${collectionRules}

    match /users/{uid}/system/entitlements {
      allow get: if owner(uid);
    }
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
`;

if (process.argv.includes('--check')) {
  if (readFileSync(path, 'utf-8') !== rules) throw Error('firestore.rules is out of date. Run npm run firebase:rules:generate.');
} else {
  writeFileSync(path, rules);
}
