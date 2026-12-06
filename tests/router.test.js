import { describe, expect, it } from 'vitest';
import { classPath, getDocumentTitle, parseRoute, routeKey } from '../src/lib/router.js';

describe('parseRoute', () => {
  it('menampilkan dashboard untuk hash kosong atau root', () => {
    for (const hash of ['', '#', '#/', undefined]) {
      expect(parseRoute(hash)).toMatchObject({ view: 'dashboard', activeClass: null });
    }
  });

  it('mengenali keempat route kelas (huruf besar/kecil)', () => {
    for (const id of ['A', 'B', 'C', 'D']) {
      expect(parseRoute(`#/kelas/${id.toLowerCase()}`)).toMatchObject({ view: 'kelas', activeClass: id });
      expect(parseRoute(`#/kelas/${id}`)).toMatchObject({ view: 'kelas', activeClass: id });
    }
  });

  it('route kelas tidak dikenal', () => {
    expect(parseRoute('#/kelas/e')).toMatchObject({ view: 'not-found', reason: 'kelas' });
    expect(parseRoute('#/kelas/%E0%A4%A')).toMatchObject({ view: 'not-found', reason: 'kelas' });
  });

  it('route lain tidak dikenal', () => {
    for (const hash of ['#/foo', '#/kelas', '#/kelas/a/b', '#konten-utama']) {
      expect(parseRoute(hash)).toMatchObject({ view: 'not-found', reason: 'halaman' });
    }
  });
});

describe('helper route', () => {
  it('membuat path kelas dan kunci route', () => {
    expect(classPath('B')).toBe('#/kelas/b');
    expect(routeKey(parseRoute('#/kelas/b'))).not.toBe(routeKey(parseRoute('#/kelas/c')));
  });

  it('membuat judul dokumen sesuai tampilan', () => {
    expect(getDocumentTitle(parseRoute('#/'))).toBe('Dashboard — Nilai Praktikum');
    expect(getDocumentTitle(parseRoute('#/kelas/a'))).toBe('Kelas A — Nilai Praktikum');
    expect(getDocumentTitle(parseRoute('#/kelas/z'))).toBe('Kelas tidak ditemukan — Nilai Praktikum');
    expect(getDocumentTitle(parseRoute('#/x'))).toBe('Halaman tidak ditemukan — Nilai Praktikum');
  });
});