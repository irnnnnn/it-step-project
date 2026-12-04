import { isEntityId } from '@/src/lib/domainValidation';
import { asRecord } from '@/src/lib/localStorage';
import { normalizeRecipeSearch } from '@/src/lib/recipeSearch';

export interface RecipeCollection {
  id: string;
  name: string;
  recipeIds: string[];
}

export interface Cookbook {
  favoriteIds: string[];
  collections: RecipeCollection[];
  notes: Record<string, string>;
}

export type CookbookAction =
  | { type: 'favorite'; recipeId: string }
  | { type: 'collection'; id: string; name: string; recipeId?: string }
  | { type: 'membership'; id: string; recipeId: string }
  | { type: 'deleteCollection'; id: string }
  | { type: 'note'; recipeId: string; text: string };

function readRecipeIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(isEntityId))] : [];
}

export function restoreCookbook(value: unknown): Cookbook {
  const saved = asRecord(value);
  const usedIds = new Set<string>();
  const collections = (Array.isArray(saved.collections) ? saved.collections : []).flatMap((raw): RecipeCollection[] => {
    const { id, name, recipeIds } = asRecord(raw);
    if (!isEntityId(id) || usedIds.has(id) || typeof name !== 'string' || !name.trim()) return [];
    usedIds.add(id);
    return [{ id, name: name.trim(), recipeIds: readRecipeIds(recipeIds) }];
  });
  const notes = Object.fromEntries(Object.entries(asRecord(saved.notes))
    .filter(([id, text]) => isEntityId(id) && typeof text === 'string' && text !== '')) as Cookbook['notes'];
  return { favoriteIds: readRecipeIds(saved.favoriteIds), collections, notes };
}

function toggleId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [id, ...ids];
}

export function hasCollectionName(collections: RecipeCollection[], name: string, exceptId?: string): boolean {
  const normalized = normalizeRecipeSearch(name);
  return collections.some((collection) => collection.id !== exceptId && normalizeRecipeSearch(collection.name) === normalized);
}

export function changeCookbook(state: Cookbook, action: CookbookAction): Cookbook {
  if (('recipeId' in action && action.recipeId !== undefined && !isEntityId(action.recipeId)) ||
      ('id' in action && !isEntityId(action.id))) return state;
  switch (action.type) {
    case 'favorite':
      return { ...state, favoriteIds: toggleId(state.favoriteIds, action.recipeId) };
    case 'collection': {
      const name = action.name.trim();
      if (!name || hasCollectionName(state.collections, name, action.id)) return state;
      const existing = state.collections.some(({ id }) => id === action.id);
      const collections = existing
        ? state.collections.map((item) => item.id === action.id ? { ...item, name } : item)
        : [...state.collections, { id: action.id, name, recipeIds: action.recipeId ? [action.recipeId] : [] }];
      return { ...state, collections };
    }
    case 'membership':
      return { ...state, collections: state.collections.map((collection) => collection.id === action.id
        ? { ...collection, recipeIds: toggleId(collection.recipeIds, action.recipeId) } : collection) };
    case 'deleteCollection':
      return { ...state, collections: state.collections.filter(({ id }) => id !== action.id) };
    case 'note': {
      const notes = { ...state.notes };
      if (action.text) notes[action.recipeId] = action.text;
      else delete notes[action.recipeId];
      return { ...state, notes };
    }
  }
}

export function getSavedRecipeIds(cookbook: Cookbook): Set<string> {
  return new Set([...cookbook.favoriteIds, ...cookbook.collections.flatMap(({ recipeIds }) => recipeIds)]);
}
