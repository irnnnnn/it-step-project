import homeRecipes from './homeRecipes.json';
import legacyRecipes from './legacyRecipes.json';
import worldRecipes from './worldRecipes.json';
import expansionRecipes from './expansionRecipes.json';
import type { CatalogRecipe } from './plannerRecipes';

// The complete editorial records are used by the data audit and index generator.
export const RAW_RECIPES = [...legacyRecipes, ...worldRecipes, ...homeRecipes, ...expansionRecipes] as CatalogRecipe[];
