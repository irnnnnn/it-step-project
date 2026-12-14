import { existsSync } from 'node:fs';
import { INGREDIENTS, LEGACY_INGREDIENT_IDS, getIngredient } from '@/src/data/ingredients';
import { INGREDIENT_PORTION_WEIGHTS } from '@/src/data/ingredientPortionWeights';
import { ingredientSubstitutionRules } from '@/src/data/ingredientSubstitutionRules';
import { HOME_PANTRY_CATEGORIES, KITCHEN_APPLIANCES, mentionsOutdoorHeat } from '@/src/data/planner';
import { EMPTY_PANTRY_STARTERS, RECIPE_COLLECTION_MEMBERS } from '@/src/data/recipeCollections';
import { BATCH_COOKING_RECIPES } from '@/src/data/recipeThemes';
import recipePreviewIds from '@/src/data/recipePreviewIds.json';
import { PLANNER_RECIPES } from '@/src/data/plannerRecipes';
import { RAW_RECIPES } from '@/src/data/recipeSources';
import { isRetailBrandId } from '@/src/data/retailBrands';
import { getRecordedOffers, PRICE_SNAPSHOT, PRODUCT_REFERENCE_SEEDS } from '@/src/data/products';
import { PRICE_REGION } from '@/src/data/retailTypes';
import { SUPERMARKETS } from '@/src/data/supermarkets';
import { createGroceryCalculator } from '@/src/lib/groceryRequirements';
import { createGroceryQuote } from '@/src/lib/menuBudget';
import { compareShoppingBaskets, getBasketNeeds } from '@/src/lib/shoppingBasket';
import { readGroceryPackage } from '@/src/lib/measurementUnits';
import { getLocalPriceDate, getRecordedPriceStatus, validatePriceSnapshot } from '@/src/lib/priceSnapshot';
import { normalizeRecipeSearch } from '@/src/lib/recipeSearch';
import type { RecipeUnit } from '@/src/types/navigation';

const errors: string[] = [];
const units = new Set<RecipeUnit>(['g', 'ml', 'piece', 'tsp', 'tbsp', 'clove', 'pinch', 'slice', 'sprig', 'head', 'small_head', 'large_sheet']);
const unique = (ids: readonly string[], location: string) => {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) errors.push(`${location}: duplicate ${id}`);
    seen.add(id);
  }
};
const positive = (value: number) => Number.isFinite(value) && value > 0;
const normalizedLabels = (labels: string[]) => labels.map(normalizeRecipeSearch);
const categoryIds = new Set<string>(HOME_PANTRY_CATEGORIES.map(({ id }) => id));

unique(INGREDIENTS.map(({ id }) => id), 'ingredient IDs');
unique(normalizedLabels(INGREDIENTS.map(({ label }) => label)), 'Ukrainian ingredient labels');
unique(normalizedLabels(INGREDIENTS.map(({ labelEn }) => labelEn)), 'English ingredient labels');
for (const { id, label, labelEn, category, kind, synonyms, measurementUnits, typicalPackages, nutritionPer100g } of INGREDIENTS) {
  if (!/^[a-z][a-z0-9_]*$/.test(id) || !label.trim() || !labelEn.trim() || !categoryIds.has(category) ||
    (kind !== undefined && kind !== 'household' && kind !== 'supply')) errors.push(`Invalid ingredient definition: ${id}`);
  for (const language of ['uk', 'en'] as const) {
    const aliases = normalizedLabels([...(synonyms?.[language] ?? [])]);
    if (aliases.some((alias) => !alias)) errors.push(`Empty ${language} synonym for ${id}`);
    unique(aliases, `${id} ${language} synonyms`);
  }
  if (measurementUnits) {
    unique(measurementUnits, `${id} measurement units`);
    if (!measurementUnits.length || measurementUnits.some((unit) => !['g', 'ml', 'piece'].includes(unit))) errors.push(`Invalid measurement units: ${id}`);
  }
  if (typicalPackages?.some(({ value, unit }) => !positive(value) || (unit === 'piece' && !Number.isInteger(value)) ||
    !measurementUnits?.some((supported) => supported === unit))) errors.push(`Invalid typical package: ${id}`);
  if (nutritionPer100g && (!Number.isSafeInteger(nutritionPer100g.fdcId) ||
    Object.values(nutritionPer100g).some((number) => !Number.isFinite(number) || number < 0))) errors.push(`Invalid nutrient reference: ${id}`);
}
for (const [alias, canonical] of Object.entries(LEGACY_INGREDIENT_IDS)) {
  if (getIngredient(alias) || !getIngredient(canonical) || getIngredient(canonical)?.kind) errors.push(`Invalid legacy alias: ${alias} → ${canonical}`);
}

let ingredientLines = 0;
let cookedLines = 0;
let drainedLines = 0;
let householdLines = 0;
let supplyLines = 0;
const recipes = new Map(RAW_RECIPES.map((recipe) => [recipe.id, recipe]));
const cookware = new Set(KITCHEN_APPLIANCES.map(({ id }) => id));
unique(RAW_RECIPES.map(({ id }) => id), 'recipe IDs');
const collectionIds = Object.values(RECIPE_COLLECTION_MEMBERS).flat();
unique(collectionIds, 'recipe collection members');
const classified = new Set(collectionIds);
for (const id of classified) {
  if (!recipes.has(id)) errors.push(`Unknown recipe in editorial collections: ${id}`);
}
for (const id of EMPTY_PANTRY_STARTERS) {
  const recipe = recipes.get(id);
  if (!recipe || recipe.difficulty !== 'easy' || recipe.cookingTimeMinutes + (recipe.waitingTimeMinutes ?? 0) > 60 ||
      recipe.appliances.some((id) => id !== 'stove' && id !== 'oven')) {
    errors.push(`Empty-pantry recommendation must be suitable for everyday cooking: ${id}`);
  }
}
for (const id of BATCH_COOKING_RECIPES) {
  if (!recipes.has(id)) errors.push(`Unknown recipe in batch-cooking theme: ${id}`);
}
unique(recipePreviewIds, 'responsive recipe preview IDs');
for (const id of recipePreviewIds) {
  if (!recipes.has(id)) errors.push(`Unknown recipe for responsive preview: ${id}`);
  for (const width of [384, 768]) {
    if (!existsSync(new URL(`../public/assets/recipes/previews/${id}-${width}.webp`, import.meta.url))) {
      errors.push(`Missing ${width}px recipe preview for ${id}`);
    }
  }
}
for (const recipe of RAW_RECIPES) {
  if (!recipe.id || !Number.isSafeInteger(recipe.baseServings) || recipe.baseServings < 1 ||
    recipe.ingredients.length !== recipe.english.ingredients.length) errors.push(`Invalid recipe or parallel translations: ${recipe.id}`);
  if (!classified.has(recipe.id)) errors.push(`Missing editorial collection for ${recipe.id}`);
  if ([recipe, ...(recipe.alternatives ?? [])].some(({ appliances }) => appliances.some((id) => !cookware.has(id)))) {
    errors.push(`Unsupported kitchen equipment: ${recipe.id}`);
  }
  if ([...recipe.steps, ...recipe.english.steps].some(({ instruction }) => mentionsOutdoorHeat(instruction)) ||
    recipe.alternatives?.some(({ steps }) => steps.some(({ uk, en }) => mentionsOutdoorHeat(uk) || mentionsOutdoorHeat(en)))) {
    errors.push(`Outdoor cooking instructions in home catalog: ${recipe.id}`);
  }
  const imagePath = recipe.imageSrc.startsWith('/src/') ? `..${recipe.imageSrc}` : `../public${recipe.imageSrc}`;
  if (!recipe.imageSrc.startsWith('/') || !existsSync(new URL(imagePath, import.meta.url))) {
    errors.push(`Missing local recipe photo for ${recipe.id}`);
  }
  if (!recipe.english || !recipe.steps?.length || recipe.english.steps?.length !== recipe.steps.length ||
      recipe.steps.some((step, index) => !step.instruction.trim() ||
        recipe.english.steps[index]?.stepNumber !== step.stepNumber || !recipe.english.steps[index]?.instruction.trim()) ||
      [recipe, recipe.english].some(({ title, shortDescription, imageAlt }) =>
        !title?.trim() || !shortDescription?.trim() || !imageAlt?.trim())) {
    errors.push(`Incomplete bilingual recipe presentation for ${recipe.id}`);
  }
  unique(recipe.steps.map(({ stepNumber }) => stepNumber), `${recipe.id} step IDs`);
  for (const nutrient of ['kcal', 'proteinG', 'fatG', 'carbsG'] as const) {
    if (!recipe.nutrition || !Number.isFinite(recipe.nutrition[nutrient]) || recipe.nutrition[nutrient] < 0) {
      errors.push(`${recipe.id}: invalid per-serving nutrition for ${nutrient}`);
    }
  }
  for (const [index, line] of recipe.ingredients.entries()) {
    ingredientLines++;
    const where = `${recipe.id} ingredient ${index + 1}`;
    const definition = getIngredient(line.ingredientId);
    if (!definition) errors.push(`${where}: missing ingredient ${line.ingredientId}`);
    if (definition?.kind === 'household') householdLines++;
    if (definition?.kind === 'supply') supplyLines++;
    const en = recipe.english.ingredients[index];
    if (!line.name?.trim() || !en?.name?.trim() || Boolean(line.note?.trim()) !== Boolean(en?.note?.trim())) errors.push(`${where}: incomplete bilingual preparation text`);
    if (line.amount !== null && (!line.amount || !positive(line.amount.value) || !units.has(line.amount.unit))) errors.push(`${where}: invalid measurement`);
    if (line.measurementBasis !== undefined) {
      if (line.measurementBasis === 'cooked') cookedLines++;
      if (line.measurementBasis === 'drained') drainedLines++;
      if (!['cooked', 'drained'].includes(line.measurementBasis) || !line.amount || !line.note?.trim() || !en?.note?.trim()) {
        errors.push(`${where}: unsupported preparation basis`);
      }
    }
    for (const id of line.alternativeIngredientIds ?? []) {
      if (!getIngredient(id) || id === line.ingredientId) errors.push(`${where}: invalid alternative ${id}`);
    }
    for (const allergen of definition?.allergens ?? []) {
      if (!recipe.allergens.includes(allergen)) errors.push(`${where}: recipe is missing ${allergen}`);
    }
  }
}

unique(ingredientSubstitutionRules.map(({ id }) => id), 'substitution rule IDs');
for (const { id, from, to, units: allowed, ratio, recipeIds } of ingredientSubstitutionRules) {
  if (!getIngredient(from) || !getIngredient(to) || from === to || !positive(ratio) || !allowed.length ||
    allowed.some((unit) => !units.has(unit))) errors.push(`Invalid substitution: ${id}`);
  for (const recipeId of recipeIds) {
    if (!recipes.get(recipeId)?.ingredients.some(({ ingredientId, amount }) => ingredientId === from && amount && allowed.includes(amount.unit))) {
      errors.push(`Substitution ${id} has no matching ingredient in ${recipeId}`);
    }
  }
}
for (const [id, weights] of Object.entries(INGREDIENT_PORTION_WEIGHTS)) {
  if (!getIngredient(id) || !weights || Object.entries(weights).some(([unit, value]) => !units.has(unit as RecipeUnit) || !positive(value))) {
    errors.push(`Invalid reference portion weight: ${id}`);
  }
}

unique(PRODUCT_REFERENCE_SEEDS.map(({ ingredientId }) => ingredientId), 'reference ingredient IDs');
unique(PRODUCT_REFERENCE_SEEDS.map(({ legacySlot }) => legacySlot), 'legacy store slots');
for (const { ingredientId, unit, priceUah } of PRODUCT_REFERENCE_SEEDS) {
  const ingredient = getIngredient(ingredientId);
  if (!ingredient || ingredient.kind || !readGroceryPackage(unit) || !positive(priceUah)) errors.push(`Invalid reference estimate: ${ingredientId}`);
}

const today = getLocalPriceDate();
try {
  validatePriceSnapshot(PRICE_SNAPSHOT, SUPERMARKETS, today);
} catch (error) {
  errors.push(String(error));
}

unique(SUPERMARKETS.map(({ id }) => id), 'supermarket IDs');
let observed = 0;
let expired = 0;
let estimates = 0;
const catalogCoverage: string[] = [];
const purchasableCount = INGREDIENTS.filter(({ kind }) => !kind).length;
for (const store of SUPERMARKETS) {
  unique(store.products.map(({ id }) => id), `${store.id} compatibility IDs`);
  unique(store.products.map(({ pantryMatchId }) => pantryMatchId), `${store.id} offer ingredient IDs`);
  const offers = getRecordedOffers(store.id);
  const ids = new Set(store.products.map(({ pantryMatchId }) => pantryMatchId));
  let inactive = 0;
  for (const [ingredientId, { product, package: pack, price }] of offers) {
    observed++;
    if (price.status === 'verified' && price.validThrough && price.validThrough < today) expired++;
    const status = getRecordedPriceStatus(price, today);
    const active = status === 'verified' || status === 'promotion';
    if (!active) inactive++;
    if ((active && !ids.has(ingredientId)) || product.ingredientId !== ingredientId || product.storeId !== store.id || product.identity !== 'catalog' ||
      pack.productId !== product.id || price.packageId !== pack.id || price.storeId !== store.id || price.status !== 'verified' ||
      price.region !== PRICE_REGION.id || !positive(price.amountUah) ||
      (product.brandId !== undefined && !isRetailBrandId(product.brandId))) errors.push(`Invalid observed offer: ${store.id}/${ingredientId}`);
  }
  for (const product of store.products) {
    const { retailProduct, package: pack, price, priceSource, pantryMatchId } = product;
    const declaredAmount = readGroceryPackage(product.unit);
    if (!retailProduct || !pack || !price || retailProduct.ingredientId !== pantryMatchId || retailProduct.storeId !== store.id ||
      pack.productId !== retailProduct.id || price.packageId !== pack.id || price.storeId !== store.id || price.region !== PRICE_REGION.id ||
      !getIngredient(pantryMatchId) || price.amountUah !== product.priceUah || product.unit !== pack.label ||
      declaredAmount?.unit !== pack.amount.unit || declaredAmount?.value !== pack.amount.value ||
      (price.status === 'verified') !== Boolean(priceSource)) {
      errors.push(`Broken retailer/product/package/price relation: ${product.id}`);
      continue;
    }
    if (price.status === 'estimate') {
      estimates++;
      if (retailProduct.identity !== 'reference' || retailProduct.brandId !== undefined || price.asOf !== null || price.source.kind !== 'reference_model' ||
        !positive(price.source.basePriceUah) || !positive(price.source.coefficient) ||
        price.amountUah !== Math.round(price.source.basePriceUah * price.source.coefficient * 10) / 10) {
        errors.push(`Invalid estimate provenance: ${product.id}`);
      }
    }
  }
  const verified = store.products.filter(({ price }) => price?.status === 'verified').length;
  catalogCoverage.push(`${store.id}: ${verified} verified, ${store.products.length - verified} reference, ${purchasableCount - store.products.length} missing, ${inactive} historical records inactive.`);
}
const auditStores = SUPERMARKETS.map((store) => ({
  store, quote: createGroceryQuote({}, store), completeBaskets: 0, onlyVerifiedPrices: 0, missingBasketLines: 0,
}));
const calculateNeeds = createGroceryCalculator({}, null);
for (const recipe of PLANNER_RECIPES) {
  const groceries = calculateNeeds([{ recipe, servings: recipe.baseServings }]);
  const comparison = compareShoppingBaskets(SUPERMARKETS, getBasketNeeds(groceries.needs, {}, {}), {});
  for (const [index, audit] of auditStores.entries()) {
    const compared = comparison.quotes[index];
    const quote = audit.quote(groceries);
    if (compared.totalUah !== quote.basketUah || compared.missing !== quote.basketUnpriced ||
        compared.referenceCount !== quote.basketReference) {
      errors.push(`${audit.store.id}/${recipe.id}: budget and supermarket comparison diverge`);
    }
    if (!compared.missing) {
      audit.completeBaskets++;
      if (!compared.referenceCount) audit.onlyVerifiedPrices++;
    }
    audit.missingBasketLines += compared.missing;
  }
}
if (errors.length) {
  for (const error of errors) console.error(error);
  process.exitCode = 1;
} else {
  console.log(`Data audit passed. ${INGREDIENTS.length} ingredient identities, ${RAW_RECIPES.length} recipes, ${ingredientLines} ingredient lines.`);
  console.log(`${householdLines} household lines, ${supplyLines} supply line, ${cookedLines} cooked-basis lines, ${drainedLines} drained-basis lines.`);
  console.log(`${SUPERMARKETS.length} retailers, ${observed} sourced price records (${expired} expired promotions), ${estimates} active reference estimates.`);
  for (const coverage of catalogCoverage) console.log(coverage);
  for (const { store, completeBaskets, onlyVerifiedPrices, missingBasketLines } of auditStores) {
    console.log(`${store.id}: ${completeBaskets}/${PLANNER_RECIPES.length} complete baskets (${onlyVerifiedPrices} with verified prices only), ${missingBasketLines} lines for review.`);
  }
}
