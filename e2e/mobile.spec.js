import { expect, test } from '@playwright/test';

test('dashboard and navigation fit a mobile viewport', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Praktikum Algoritma dan Pemrograman 1' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Kelas A, 50 praktikan/ })).toBeVisible();

  const viewportWidth = page.viewportSize().width;
  const documentWidth = await page.locator('html').evaluate((element) => element.scrollWidth);
  expect(documentWidth).toBeLessThanOrEqual(viewportWidth);

  const toggle = page.getByRole('button', { name: 'Kelas' });
  await toggle.tap();
  await expect(page.locator('#kelas-menu')).toBeVisible();
});

test('class data table scrolls inside its container without widening the page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Kelas A, 50 praktikan/ }).tap();

  const table = page.locator('.table-wrap');
  await expect(table).toBeVisible();

  const dimensions = await table.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect(dimensions.scrollWidth).toBeGreaterThan(dimensions.clientWidth);

  const documentWidth = await page.locator('html').evaluate((element) => element.scrollWidth);
  expect(documentWidth).toBeLessThanOrEqual(page.viewportSize().width);
});
