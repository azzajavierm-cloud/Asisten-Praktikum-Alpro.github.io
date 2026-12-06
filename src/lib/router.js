import { APP_CONFIG } from '../config.js';

/**
 * Parsing route hash. Hasil:
 *   { view: 'dashboard' | 'kelas' | 'not-found', activeClass: 'A'..'D' | null, reason: 'kelas' | 'halaman' | null }
 */
export function parseRoute(hash, kelas = APP_CONFIG.kelas) {
  const raw = typeof hash === 'string' ? hash : '';
  const path = raw.replace(/^#/, '').split('?')[0].replace(/\/+$/, '');

  if (path === '') return { view: 'dashboard', activeClass: null, reason: null };

  const match = /^\/kelas\/([^/]+)$/i.exec(path);
  if (match) {
    let param = match[1];
    try {
      param = decodeURIComponent(param);
    } catch {
      // Pertahankan teks asli bila encoding rusak.
    }
    const id = param.toUpperCase();
    if (kelas.includes(id)) return { view: 'kelas', activeClass: id, reason: null };
    return { view: 'not-found', activeClass: null, reason: 'kelas' };
  }

  return { view: 'not-found', activeClass: null, reason: 'halaman' };
}

export function routeKey(route) {
  return `${route.view}:${route.activeClass ?? route.reason ?? ''}`;
}

export function classPath(classId) {
  return `#/kelas/${String(classId).toLowerCase()}`;
}

export function getDocumentTitle(route, config = APP_CONFIG) {
  const siteTitle = `${config.namaSitus} — Nilai Praktikum`;
  if (route.view === 'dashboard') return siteTitle;
  if (route.view === 'kelas') return `Kelas ${route.activeClass} — Nilai Praktikum`;
  return route.reason === 'kelas'
    ? `Kelas tidak ditemukan — Nilai Praktikum`
    : `Halaman tidak ditemukan — Nilai Praktikum`;
}