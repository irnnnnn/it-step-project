export const button = (page, name) => page.getByRole('button', { name, exact: true });

export async function openNewRecipe(page, language) {
  const english = language === 'en';
  const title = english ? 'New recipe' : 'Новий рецепт';
  await button(page, title).click();
  return page.getByRole('dialog', { name: title, exact: true });
}

export async function fillPersonalRecipe(dialog, title, language = 'uk', ingredient = 'potato') {
  const loc = (uk, en) => language === 'en' ? en : uk;
  await dialog.getByLabel(loc('Назва рецепта', 'Recipe title'), { exact: true }).fill(title);
  await button(dialog, loc('Вибрати з каталогу', 'Choose from catalog')).click();
  await dialog.getByRole('searchbox', { name: loc('Пошук інгредієнта в каталозі', 'Search ingredient catalog') })
    .fill(ingredient === 'potato' ? loc('картоплю', 'potato') : loc('морква', 'carrot'));
  await button(dialog, ingredient === 'potato' ? loc('Картопля', 'Potatoes') : loc('Морква', 'Carrots')).click();
  await dialog.getByLabel(loc('Кількість 1', 'Amount 1'), { exact: true }).fill('300');
  await dialog.getByLabel(loc('Крок 1', 'Step 1'), { exact: true }).fill(loc('Підготуй інгредієнти.', 'Prepare the ingredients.'));
}
