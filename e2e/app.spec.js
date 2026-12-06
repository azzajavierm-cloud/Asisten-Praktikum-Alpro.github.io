import { expect, test } from '@playwright/test';

test('dashboard loads and links to each class', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle('Provicom — Nilai Praktikum');
  await expect(
    page.getByRole('heading', { name: 'Praktikum Algoritma dan Pemrograman 1' }),
  ).toBeVisible();
  await expect(page.getByRole('note')).toContainText('Bukan data mahasiswa sebenarnya.');
  await expect(page.locator('footer')).toContainText('Demo Asisten Praktikum Alpro (Data Sintetis)');
  await expect(page.locator('[data-stat="total-kelas"]')).toHaveText('4');
  await expect(page.locator('[data-stat="total-praktikan"]')).toHaveText('200');
  await expect(page.getByRole('link', { name: /Kelas A, 50 praktikan/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Kelas D, 50 praktikan/ })).toBeVisible();
});

test('class navigation, search, and sorting work in a real browser', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Kelas A, 50 praktikan/ }).click();

  await expect(page).toHaveURL(/#\/kelas\/a$/);
  await expect(page).toHaveTitle('Kelas A — Nilai Praktikum');
  await expect(page.getByRole('heading', { name: 'Kelas A' })).toBeVisible();
  await expect(page.locator('#tbody-praktikan tr')).toHaveCount(50);

  const firstNrp = await page.locator('#tbody-praktikan tr').first().locator('td').nth(1).textContent();
  await page.locator('#cari-praktikan').fill(firstNrp.trim());
  await expect(page.locator('#tbody-praktikan tr')).toHaveCount(1);
  await expect(page.locator('#ringkasan-hasil')).toHaveText('Menampilkan 1 dari 50 praktikan');

  await page.locator('#cari-praktikan').fill('');
  await page.locator('#urutkan').selectOption('nilai-desc');
  const scores = await page.locator('#tbody-praktikan td.score').allTextContents();
  const firstScore = Number(scores[0].replace(',', '.'));
  const secondScore = Number(scores[1].replace(',', '.'));
  expect(firstScore).toBeGreaterThanOrEqual(secondScore);
});

test('navigation menu supports keyboard dismissal and unknown routes', async ({ page }) => {
  await page.goto('/');

  const toggle = page.getByRole('button', { name: 'Kelas' });
  const menu = page.locator('#kelas-menu');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(menu).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeHidden();

  await page.evaluate(() => {
    window.location.hash = '#/alamat-tidak-ada';
  });
  await expect(page.getByRole('heading', { name: 'Halaman tidak ditemukan' })).toBeVisible();
});
