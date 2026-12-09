import { expect } from 'playwright/test';

export async function openAccountSection(page, section) {
  const nav = page.locator('main nav');
  const select = nav.getByRole('combobox');
  await expect(nav).toBeVisible();
  if (await select.isVisible()) {
    await select.selectOption(section);
    await expect(select).toHaveValue(section);
  } else {
    const link = nav.locator(`a[href="#${section}"]`);
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'page');
  }
}

export async function openAccountCloud(page) {
  await openAccountSection(page, 'security');
  const details = page.locator('#profile-section > div > details');
  await expect(details.locator('summary')).toBeVisible();
  if (await details.getAttribute('open') === null) await details.locator('summary').click();
  await expect(details).toHaveJSProperty('open', true);
}
