import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { makeInstructions } from './expansion-methods.mjs';

const readJson = (location) => JSON.parse(readFileSync(new URL(location, import.meta.url), 'utf8'));
const registry = new Map(readJson('../../src/data/ingredients.json').map((item) => [item.id, item]));
const nutrition = readJson('../home-recipe-nutrition.json');
const directory = new URL('./', import.meta.url);
const categories = { breakfast: 'Сніданок', lunch: 'Обід', dinner: 'Вечеря', snack: 'Перекус' };
const categoryName = {
  soup: ['Домашній суп', 'Homemade soup'], main: ['Основна страва', 'Main course'],
  side: ['Домашній гарнір', 'Homemade side'], salad: ['Домашній салат', 'Homemade salad'],
  starter: ['Закуска', 'Appetizer'], bread: ['Домашня випічка', 'Home baking'],
  dessert: ['Домашній десерт', 'Homemade dessert'], drink: ['Домашній напій', 'Homemade drink'],
};
const dislikes = { onion: 'onion', red_onion: 'onion', spring_onion: 'onion', leek: 'onion', garlic: 'garlic', mushrooms: 'mushrooms',
  eggplant: 'eggplant', zucchini: 'zucchini', pepper: 'bell_pepper', chicken_liver: 'liver', bacon: 'pork_fat',
  broccoli: 'broccoli', beetroot: 'beetroot', beet_greens: 'beetroot', chilli: 'chili', raisins: 'raisins' };
const vegetarian = (id, info) => info.category !== 'meat' &&
  !['chicken_stock', 'beef_stock', 'stock', 'lard', 'smoked_pork_fat', 'gelatin'].includes(id);
const vegan = (id, info) => vegetarian(id, info) && !info.allergens?.some((x) => ['dairy', 'eggs', 'honey'].includes(x));
const unique = (array) => [...new Set(array)];
const nutrientKeys = ['kcal', 'proteinG', 'fatG', 'carbsG'];

export function parseExpansion() {
  return readdirSync(directory).filter((file) => /^\d{2}\.txt$/.test(file)).flatMap((file) =>
    readFileSync(new URL(file, directory), 'utf8').split('\n').filter((line) => line.trim() && !line.startsWith('#')).map((line) => {
      const [slot, id, uk, en, data, ingredients, ukSteps, enSteps] = line.split('|');
      try {
        const [method, dish, meal, timeRaw, portions, tags = '', temperature = '190', wait = '0', safety = '0', gear] = data.trim().split(/\s+/);
        const [prep, time] = timeRaw.split('+').map(Number);
        if (!Number.isInteger(prep) || !Number.isInteger(time) || prep < 1 || time < 0 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) {
          throw new Error('Invalid time or ID');
        }
        const groups = ingredients.trim().split('/').map((group) => group.trim().split(/\s+/).filter(Boolean).map((token) => {
          const [, ingred, amount, suffix, basis] = token.match(/^([a-z_]+)=(\d+(?:\.\d+)?)([mp]?)([cd]?)$/) ?? [];
          const entry = registry.get(ingred);
          if (!entry) throw new Error(`Unknown ingredient: ${token}`);
          const ref = basis ? nutrition[`${ingred}:${basis}`] ?? nutrition[ingred] : nutrition[ingred];
          const unit = suffix === 'p' ? 'piece' : suffix === 'm' ? 'ml' : 'g';
          const value = Number(amount);
          const factor = unit === 'g' ? 1 : unit === 'ml' ? ref?.gramsPerMl : ref?.gramsPerPiece;
          if (!ref || !Number.isFinite(factor) || !value) throw new Error(`Missing nutrient data: ${token}`);
          const note = basis === 'c' ? ['У вже приготованому вигляді', 'Already cooked']
            : basis === 'd' ? ['Вага після зціджування', 'Drained weight'] : [];
          return { ref, grams: value * factor * (ref.edibleFraction ?? 1), entry, line: {
            name: entry.label, ingredientId: ingred, amount: { value, unit },
            ...(note.length ? { note: note[0], measurementBasis: basis === 'c' ? 'cooked' : 'drained' } : {}),
          }, english: { name: entry.labelEn, ...(note.length ? { note: note[1] } : {}) } };
        }));
        const entries = groups.flat();
        if (entries.length !== unique(entries.map(({ entry }) => entry.id)).length) throw new Error('Repeated ingredient');
        const allergens = unique(entries.flatMap(({ entry }) => entry.allergens ?? []));
        const diets = ['no_limits'];
        if (entries.every(({ entry }) => vegetarian(entry.id, entry))) diets.push('vegetarian');
        if (entries.every(({ entry }) => vegan(entry.id, entry))) diets.push('vegan', 'fasting');
        if (!allergens.includes('gluten')) diets.push('gluten_free');
        const perPortion = Object.fromEntries(nutrientKeys.map((key) => {
          const scale = key === 'kcal' ? 1 : 10;
          const amount = entries.reduce((acc, row) => acc + row.grams * row.ref.per100g[key] / 100, 0) / Number(portions);
          return [key, Math.round(scale * amount) / scale];
        }));
        if (perPortion.proteinG >= 25) diets.push('high_protein');
        const names = Array.from({ length: 4 }, (_, i) => ({
          uk: groups[i]?.map(({ line }) => line.name.toLocaleLowerCase('uk')).join(', ') ?? '',
          en: groups[i]?.map(({ english }) => english.name.toLowerCase()).join(', ') ?? '',
        }));
        const translated = ukSteps && enSteps ? ukSteps.split('~').map((step, i) => [step, enSteps.split('~')[i]])
          : makeInstructions(method, names, { time, prep, temperature: Number(temperature), wait: Number(wait), safe: Number(safety) });
        if (translated.length < 3 || translated.some((pair) => pair.some((step) => !step?.trim()))) throw new Error('Incomplete translated instructions');
        const includesMeasurement = (instruction) => /\d\s+(?:г|мл|g|ml)(?!\p{L})/u.test(instruction);
        const step = (instruction, index) => ({
          stepNumber: String(index + 1).padStart(2, '0'),
          instruction: instruction.trim(),
          ...(includesMeasurement(instruction) && { scaleMeasurements: true }),
        });
        const steps = translated.map(([uk], index) => step(uk, index));
        const regular = tags.includes('t') ? 'UA' : 'home';
        const classification = tags.includes('t') ? 'traditional' : tags.includes('b') ? 'budget' : tags.includes('o') ? 'occasion' : 'everyday';
        const appliances = gear ? gear.replace(/_/g, '').split(',').filter(Boolean)
          : method === 'puree' ? ['stove', 'blender']
            : ['roast', 'quickbread', 'yeast', 'pastry', 'custard', 'crumble'].includes(method) ? ['oven']
              : ['salad', 'spread'].includes(method) ? [] : ['stove'];
        const group = categoryName[dish] ?? ['Домашній сніданок', 'Home breakfast'];
        const mainNames = (language) => entries.filter(({ line }) => !['water','salt','oil','black_pepper'].includes(line.ingredientId)).slice(0, 3)
          .map(({ line, english }) => (language === 'uk' ? line.name : english.name).toLowerCase()).join(', ');
        const mealOptions = meal === 'lunch' || meal === 'dinner' ? [meal, meal === 'lunch' ? 'dinner' : 'lunch'] : [meal];
        const recipe = {
          id, origin: regular, difficulty: tags.includes('m') || method === 'yeast' ? 'medium' : 'easy', dishType: dish,
          category: categories[meal], title: uk, imageSrc: `/assets/recipes/expansion/${id}.webp`,
          imageAlt: uk, aspectClassName: 'aspect-[4/3]', columnClassName: '', preparationTimeMinutes: prep, cookingTimeMinutes: prep + time,
          ...(Number(wait) ? { waitingTimeMinutes: Number(wait) } : {}),
          baseServings: Number(portions), nutrition: perPortion, ...(tags.includes('l') && { useLeftovers: true }), shortDescription: `${group[0]} зі звичних продуктів. Основні інгредієнти — ${mainNames('uk')}.`,
          meals: mealOptions, diets, vibes: ['home_classic', ...(prep + time + Number(wait) <= 30 ? ['quick_simple'] : []),
            ...(dish === 'salad' ? ['fresh_veggies'] : []), ...(['braise','grain','soup'].includes(method) ? ['one_pan'] : [])],
          allergens, dislikableIngredients: unique(entries.flatMap(({ entry }) => dislikes[entry.id] ?? [])),
          appliances, ingredients: entries.map(({ line }) => line), steps,
          english: { title: en, imageAlt: en, shortDescription: `${group[1]} made with everyday ingredients. Key ingredients are ${mainNames('en')}.`,
            ingredients: entries.map(({ english }) => english), steps: translated.map(([, en], index) => step(en, index)) },
          credits: { generatedImage: true },
        };
        return { slot: `${file.slice(0, 2)}-${slot}`, classification, batch: tags.includes('f'), recipe };
      } catch (error) {
        throw new Error(`${file} ${id}: ${error.message}`, { cause: error });
      }
    }));
}

if (process.argv[1]?.endsWith('/build-expansion.mjs')) {
  const rows = parseExpansion();
  const check = process.argv.includes('--check');
  const emit = (name, value) => {
    const file = new URL(`../../src/data/${name}.json`, import.meta.url);
    const json = JSON.stringify(value, null, 2) + '\n';
    if (!check) writeFileSync(file, json);
    else if (readFileSync(file, 'utf8') !== json) throw new Error(`Run npm run recipes:content to regenerate ${name}`);
  };
  emit('expansionRecipes', rows.map(({ recipe }) => recipe));
  emit('expansionRecipeGroups', Object.fromEntries(['traditional','budget','occasion','everyday','batch'].map((group) =>
    [group, rows.filter(({ classification, batch }) => group === 'batch' ? batch : classification === group).map(({ recipe }) => recipe.id)])));
  console.log(`${check ? 'Checked' : 'Built'} ${rows.length} expansion recipes`);
}
