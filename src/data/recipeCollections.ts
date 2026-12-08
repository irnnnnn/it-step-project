import expansionRecipeGroups from './expansionRecipeGroups.json';
import homeRecipeGroups from '@/src/data/homeRecipeGroups.json';

export const RECIPE_COLLECTIONS = [
  { id: 'everyday', uk: 'Повсякденні домашні страви', en: 'Everyday home cooking' },
  { id: 'budget', uk: 'Бюджетні страви', en: 'Budget-friendly dishes' },
  { id: 'traditional', uk: 'Українська традиційна кухня', en: 'Traditional Ukrainian cooking' },
  { id: 'international', uk: 'Популярні міжнародні страви', en: 'International classics' },
  { id: 'occasion', uk: 'Незвичайні та святкові рецепти', en: 'Unusual & special-occasion recipes' },
] as const;

export type RecipeCollectionId = typeof RECIPE_COLLECTIONS[number]['id'];

export const RECIPE_COLLECTION_MEMBERS: Readonly<Record<RecipeCollectionId, readonly string[]>> = {
  everyday: [
    'vegetable-ragout', 'homemade-plov', 'herb-chicken-veggies', 'pumpkin-cream-soup',
    'roasted-chicken-potatoes', 'baked-hake-lemon', 'buckwheat-meatballs', 'crispy-chicken-lavash',
    'turkey-stirfry-pepper', 'pork-cabbage-stew', 'airfryer-chicken-thighs', 'cheese-omelette-herbs',
    'pasta-creamy-chicken', 'cottage-cheese-apple-bake', 'beef-goulash-puree', 'banana-berry-smoothie',
    'meatball-soup', 'keto-pork-zucchini', 'adobo', 'frikadeller',
    ...homeRecipeGroups.everyday,
    ...expansionRecipeGroups.everyday,
  ],
  budget: [
    'oatmeal-banana-berries', 'potato-bacon-skillet', 'vegan-buckwheat-veggies', 'zucchini-fritters',
    'beetroot-garlic-salad', 'cabbage-carrot-salad', 'garlic-cheese-toasts', 'tortilla-espanola',
    'pierogi-ruskie', 'schwaebischer-kartoffelsalat', 'moros-y-cristianos', 'patatas-bravas',
    'mamaliga', 'soda-bread', 'bryndzove-halusky', 'saltibarsciai',
    'draniki', 'chakalaka', 'tavce-gravce', 'colcannon',
    'rolex-uganda', 'baleadas',
    ...homeRecipeGroups.budget,
    ...expansionRecipeGroups.budget,
  ],
  traditional: [
    'ukrainian-borscht', 'breakfast-syrnyky', 'banosh-brynza', 'green-borscht-sorrel',
    'buckwheat-mushroom-holubtsi', 'varenyky-z-vyshnyamy',
    ...homeRecipeGroups.traditional,
    ...expansionRecipeGroups.traditional,
  ],
  international: [
    'tomato-basil-pasta', 'shakshuka-skillet', 'greek-fresh-salad', 'spaghetti-carbonara',
    'ratatouille', 'khachapuri-imeruli', 'guacamole', 'murgh-makhani',
    'pad-thai', 'gong-bao-chicken', 'kaesespaetzle', 'bibimbap',
    'souvlaki', 'hummus', 'langos', 'fish-and-chips',
    'shepherds-pie', 'wiener-schnitzel', 'nasi-goreng', 'koettbullar',
    'pizza-margherita', 'samosa', 'jiaozi', 'yangzhou-fried-rice',
    'stamppot', 'quiche-lorraine', 'lahmacun', 'spanakopita',
    'cevapi', 'banitsa', 'lohikeitto', 'roesti',
    'kapustnica', 'fattoush', 'gemista', 'avgolemono',
    'sernik', 'chakhokhbili', 'appelkaka', 'erwtensoep',
    'arroz-con-pollo-cubano', 'tarator', 'anzac-biscuits', 'french-onion-soup',
    'miso-soup', 'smorrebrod', 'kulajda',
    ...homeRecipeGroups.international,
  ],
  occasion: [
    'risotto-alla-milanese', 'dal-tadka', 'katsudon', 'croquetas-de-jamon',
    'lomo-saltado', 'mapo-tofu', 'coq-au-vin', 'creme-brulee',
    'zurek', 'gyudon', 'harira', 'apfelstrudel',
    'bacalhau-a-bras', 'pastel-de-nata', 'empanadas-argentinas', 'kanelbullar',
    'ful-medames', 'tahdig', 'samsa', 'chapli-kebab',
    'poffertjes', 'jollof-rice', 'arepas', 'okonomiyaki',
    'baklava', 'momo', 'sarmale', 'irish-stew',
    'cachapas', 'llapingachos', 'brik', 'cepelinai',
    'hainanese-chicken-rice', 'sukuma-wiki', 'yassa-poulet', 'kjotsupa',
    'jota', 'lamingtons', 'pavlova', 'hangi-style-chicken',
    'gallo-pinto', 'buuz', 'masala-dosa', 'nikujaga',
    'sardinhas-assadas', 'risalamande', 'belgian-waffles', 'skyr-with-berries',
    'muhammara', 'chorreadas', 'kaya-toast', 'rice-and-peas',
    'bigos', 'hoppers', 'causa-limena',
    ...homeRecipeGroups.occasion,
    ...expansionRecipeGroups.occasion,
  ],
};

// Familiar formats with staple ingredients, regardless of the dish's recorded origin.
export const EMPTY_PANTRY_STARTERS: ReadonlySet<string> = new Set([
  'vegetable-ragout', 'herb-chicken-veggies', 'roasted-chicken-potatoes', 'baked-hake-lemon',
  'pork-cabbage-stew', 'meatball-soup', 'crispy-chicken-lavash', 'pasta-creamy-chicken',
  'cheese-omelette-herbs', 'oatmeal-banana-berries', 'vegan-buckwheat-veggies', 'potato-bacon-skillet',
  'cabbage-carrot-salad', 'zucchini-fritters', 'draniki', 'garlic-cheese-toasts',
  'breakfast-syrnyky', 'banosh-brynza',
  'banana-oat-pancakes', 'buckwheat-with-mushrooms', 'cabbage-apple-slaw',
  'cabbage-carrot-rice-pilaf', 'chicken-mushroom-skillet', 'chicken-sour-cream-dill',
  'chopped-chicken-zucchini-patties', 'cottage-cheese-onion-macaroni', 'cucumber-radish-dill-salad',
  'folded-spinach-omelette', 'hake-tomato-carrots', 'light-chicken-rice-soup',
  'mashed-egg-rye-sandwiches', 'paprika-potato-wedges', 'rustic-red-lentil-tomato-soup',
  'rye-toast-curds-radish', 'spinach-potato-egg-soup', 'summer-zucchini-potato-soup',
  'tuna-pea-pasta',
]);

const collectionByRecipe = new Map<string, RecipeCollectionId>();
for (const { id } of RECIPE_COLLECTIONS) {
  for (const recipeId of RECIPE_COLLECTION_MEMBERS[id]) collectionByRecipe.set(recipeId, id);
}

export function getRecipeCollection(recipeId: string): RecipeCollectionId | undefined {
  return collectionByRecipe.get(recipeId);
}
