import { afterEach, describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { APP_CONFIG } from '../src/config.js';
import { initApp } from '../src/main.js';

const config = {
  ...APP_CONFIG,
  kelas: ['A', 'B'],
  jumlahPerKelas: 2,
};

const data = {
  A: [
    { nama: 'Budi Santoso', nrp: '2026000001', nilai: 80 },
    { nama: 'Andi Wijaya', nrp: '2026000002', nilai: 90 },
  ],
  B: [
    { nama: 'Citra Lestari', nrp: '2026000003', nilai: 85 },
    { nama: 'Dewi Putri', nrp: '2026000004', nilai: 95 },
  ],
};

const openApps = [];

function setup({ students = data, appConfig = config } = {}) {
  const dom = new JSDOM(
    '<!doctype html><html><head><title>Test</title></head><body><div id="nav-root"></div><main><div id="app-view"></div></main><div id="live-region" aria-live="polite"></div></body></html>',
    { url: 'https://example.test/' },
  );
  const api = initApp({ data: students, config: appConfig, doc: dom.window.document });
  openApps.push({ api, win: dom.window });
  return { dom, api, doc: dom.window.document, win: dom.window };
}

afterEach(() => {
  vi.useRealTimers();
  openApps.splice(0).forEach(({ api, win }) => {
    api.destroy();
    win.close();
  });
  delete globalThis.__nilaiPraktikumReady;
});

describe('integrasi initApp', () => {
  it('merender dashboard, ringkasan, dan navigasi dari data yang diberikan', () => {
    const { api, doc } = setup();

    expect(api.state.view).toBe('dashboard');
    expect(doc.querySelector('#app-view h1').textContent).toBe(config.namaPraktikum);
    expect(doc.querySelector('[data-stat="total-kelas"]').textContent).toBe('2');
    expect(doc.querySelector('[data-stat="total-praktikan"]').textContent).toBe('4');
    expect(doc.querySelectorAll('#nav-root a[data-kelas]')).toHaveLength(2);
    const brand = doc.querySelector('#nav-brand');
    expect(brand.querySelector('img').getAttribute('src')).toContain('/logoProvicomCuy.png');
    expect(brand.querySelector('img').getAttribute('alt')).toBe('Logo Provicom');
    expect(brand.classList.contains('no-underline')).toBe(true);
    expect(doc.querySelector('[role="note"].badge').textContent).toContain('Bukan data mahasiswa sebenarnya.');
    expect(doc.querySelector('.class-card').textContent).toContain('Rata-rata:');
    expect(doc.querySelector('.class-card').tagName).toBe('A');
    expect(doc.title).toBe('Provicom — Nilai Praktikum');
    expect(globalThis.__nilaiPraktikumReady).toBe(true);
  });

  it('berpindah ke halaman kelas dan menghubungkan pencarian dengan tabel', async () => {
    const { api, doc, win } = setup();
    const changed = new Promise((resolve) => win.addEventListener('hashchange', resolve, { once: true }));

    win.location.hash = '#/kelas/a';
    await changed;

    expect(api.state).toMatchObject({ view: 'kelas', activeClass: 'A' });
    expect(doc.querySelector('#judul-halaman').textContent).toBe('Kelas A');
    expect(doc.querySelectorAll('#tbody-praktikan tr')).toHaveLength(2);
    expect(doc.title).toBe('Kelas A — Nilai Praktikum');

    const input = doc.querySelector('#cari-praktikan');
    input.value = 'andi';
    input.dispatchEvent(new win.Event('input', { bubbles: true }));

    expect(api.state.query).toBe('andi');
    expect(doc.querySelectorAll('#tbody-praktikan tr')).toHaveLength(1);
    expect(doc.querySelector('#tbody-praktikan').textContent).toContain('Andi Wijaya');
    expect(doc.querySelector('#ringkasan-hasil').textContent).toBe('Menampilkan 1 dari 2 praktikan');
  });

  it('mengubah urutan tabel dan membersihkan pencarian melalui kontrol UI', async () => {
    const { doc, win } = setup();
    const changed = new Promise((resolve) => win.addEventListener('hashchange', resolve, { once: true }));

    win.location.hash = '#/kelas/a';
    await changed;

    const select = doc.querySelector('#urutkan');
    select.value = 'nilai-desc';
    select.dispatchEvent(new win.Event('change', { bubbles: true }));
    expect(doc.querySelector('#tbody-praktikan tr:first-child').textContent).toContain('Andi Wijaya');

    const input = doc.querySelector('#cari-praktikan');
    input.value = 'tidak-ada';
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
    expect(doc.querySelector('#kosong').hidden).toBe(false);
    expect(doc.querySelector('#tabel-wrap').hidden).toBe(true);

    doc.querySelector('[data-action="hapus-pencarian"]').click();
    expect(input.value).toBe('');
    expect(doc.querySelector('#kosong').hidden).toBe(true);
    expect(doc.querySelectorAll('#tbody-praktikan tr')).toHaveLength(2);
  });

  it('menangani menu navigasi, Escape, dan route yang tidak dikenal', async () => {
    const { doc, win } = setup();
    const toggle = doc.querySelector('#kelas-toggle');

    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(doc.querySelector('#kelas-menu').hidden).toBe(false);

    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(doc.activeElement).toBe(toggle);

    const changed = new Promise((resolve) => win.addEventListener('hashchange', resolve, { once: true }));
    win.location.hash = '#/alamat-tidak-ada';
    await changed;

    expect(doc.querySelector('#app-view h1').textContent).toBe('Halaman tidak ditemukan');
  });

  it('menolak konfigurasi tidak valid sebelum merender dashboard', () => {
    const invalidConfig = { ...config, locale: 'not_a_locale' };
    const { doc } = setup({ appConfig: invalidConfig });

    expect(doc.title).toBe('Konfigurasi tidak valid — Provicom');
    expect(doc.querySelector('[role="alert"] h1').textContent).toBe('Data nilai belum dapat ditampilkan');
    expect(doc.querySelector('#nav-root').children).toHaveLength(0);
  });

  it('menolak data tidak valid tanpa merender data kelas', () => {
    const invalidData = { ...data, A: [data.A[0]] };
    const { api, doc } = setup({ students: invalidData });

    expect(api.state.view).toBe('dashboard');
    expect(doc.querySelector('[role="alert"] h1').textContent).toBe('Data nilai belum dapat ditampilkan');
    expect(doc.querySelector('#nav-root').children).toHaveLength(0);
  });

  it('aman dihancurkan lebih dari sekali', () => {
    const { api } = setup();

    api.destroy();
    expect(api.listenerCount()).toBe(0);

    expect(() => api.destroy()).not.toThrow();
    expect(api.listenerCount()).toBe(0);
  });

  it('tidak memperbarui live region dari timer setelah aplikasi dihancurkan', async () => {
    const { api, doc, win } = setup();
    const changed = new Promise((resolve) => win.addEventListener('hashchange', resolve, { once: true }));

    win.location.hash = '#/kelas/a';
    await changed;

    vi.useFakeTimers();
    const input = doc.querySelector('#cari-praktikan');
    input.value = 'andi';
    input.dispatchEvent(new win.Event('input', { bubbles: true }));

    const titleBeforeDestroy = doc.title;
    api.destroy();
    vi.advanceTimersByTime(500);

    // Event navigasi yang datang setelah teardown tidak boleh mengubah state atau UI.
    win.location.hash = '#/';
    win.dispatchEvent(new win.Event('hashchange'));

    expect(api.listenerCount()).toBe(0);
    expect(doc.querySelector('#live-region').textContent).toBe('');
    expect(api.state).toMatchObject({ view: 'kelas', activeClass: 'A', query: 'andi' });
    expect(doc.title).toBe(titleBeforeDestroy);
  });

  it('melepas seluruh event listener saat aplikasi dihancurkan', () => {
    const { api } = setup();

    expect(api.listenerCount()).toBeGreaterThan(0);
    api.destroy();
    expect(api.listenerCount()).toBe(0);
  });

  it('menampilkan data yang menyerupai HTML sebagai teks, bukan elemen aktif', async () => {
    const payload = '<img src=x onerror="window.__xssExecuted=true">';
    const unsafeData = {
      ...data,
      A: [{ ...data.A[0], nama: payload }, data.A[1]],
    };
    const { doc, win } = setup({ students: unsafeData });
    const changed = new Promise((resolve) => win.addEventListener('hashchange', resolve, { once: true }));

    win.location.hash = '#/kelas/a';
    await changed;

    expect(doc.querySelector('#tbody-praktikan').textContent).toContain(payload);
    expect(doc.querySelector('#tbody-praktikan img')).toBeNull();
    expect(win.__xssExecuted).toBeUndefined();
  });
});
