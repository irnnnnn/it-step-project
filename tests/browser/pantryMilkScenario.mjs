import { expect } from 'playwright/test';

export const firstMilkDates = { openedOn: '2026-12-12', expiresOn: '2026-12-26' };
export const secondMilkDates = { openedOn: '2026-12-01', expiresOn: '2026-12-15' };
const names = {
  uk: {
    milk: 'Молоко', addIngredients: 'Додати продукти', addLot: 'Додати партію', lots: 'Партії', search: 'Пошук у каталозі продуктів',
    qty: 'Кількість', unit: 'Одиниця', expires: 'Термін придатності', opened: 'Відкрито', save: 'Зберегти',
    edit: 'Редагувати', added: 'Партію додано до запасів.', close: 'Закрити вікно', quantities: ['1 л', '500 мл'],
  },
  en: {
    milk: 'Milk', addIngredients: 'Add ingredients', addLot: 'Add lot', lots: 'Lots', search: 'Search ingredient catalog',
    qty: 'Quantity', unit: 'Unit', expires: 'Expiry date', opened: 'Opened on', save: 'Save',
    edit: 'Edit', added: 'Lot added to your pantry.', close: 'Close dialog', quantities: ['1 L', '500 mL'],
  },
};
const button = (root, name) => root.getByRole('button', { name, exact: true });

export function milkCard(page, language = 'uk') {
  const { lots, milk } = names[language];
  return button(page, `${lots} · ${milk}`);
}

export async function addSecondMilkLot(page, language = 'uk', preparePicker) {
  const copy = names[language];
  await button(page, copy.addIngredients).first().click();
  const picker = page.getByRole('dialog', { name: copy.addIngredients, exact: true });
  const search = picker.getByRole('searchbox', { name: copy.search });
  await preparePicker?.(picker, search);
  await search.fill(copy.milk);
  await button(picker, `${copy.addLot} · ${copy.milk}`).click();
  const form = page.getByRole('dialog', { name: `${copy.addLot} · ${copy.milk}`, exact: true });
  await expect(form.getByLabel(copy.qty, { exact: true })).toHaveValue('');
  await form.getByLabel(copy.qty, { exact: true }).fill('500');
  await form.getByLabel(copy.unit, { exact: true }).selectOption('ml');
  await form.getByLabel(copy.expires, { exact: true }).fill(secondMilkDates.expiresOn);
  await form.getByLabel(copy.opened, { exact: true }).fill(secondMilkDates.openedOn);
  await button(form, copy.save).click();
  await expect(picker.getByText(copy.added, { exact: true })).toBeVisible({ timeout: 20000 });
  await expect(search).toHaveValue(copy.milk);
  return picker;
}

export async function openMilkLots(page, language = 'uk') {
  const { lots, milk } = names[language];
  await milkCard(page, language).click();
  return page.getByRole('dialog', { name: `${lots} · ${milk}`, exact: true });
}

export async function checkMilkLots(dialog, language = 'uk', originalDates = firstMilkDates) {
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  for (const [index, { expiresOn, openedOn }] of [originalDates, secondMilkDates].entries()) {
    const lot = dialog.getByRole('listitem').filter({ hasText: expiresOn });
    await expect(lot).toContainText(openedOn);
    await expect(lot.getByText(names[language].quantities[index], { exact: true })).toBeVisible();
  }
}

export async function editMilkLot(dialog, expiresOn, updates, language = 'uk') {
  const copy = names[language];
  const lot = dialog.getByRole('listitem').filter({ hasText: expiresOn });
  await button(lot, copy.edit).click();
  if (updates.quantity !== undefined) await dialog.getByLabel(copy.qty, { exact: true }).fill(updates.quantity);
  if (updates.expiresOn) await dialog.getByLabel(copy.expires, { exact: true }).fill(updates.expiresOn);
  if (updates.openedOn) await dialog.getByLabel(copy.opened, { exact: true }).fill(updates.openedOn);
  await button(dialog, copy.save).click();
  await expect(dialog.getByRole('form')).toHaveCount(0);
}
