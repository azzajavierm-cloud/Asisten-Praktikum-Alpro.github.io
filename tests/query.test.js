import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SORT,
  filterStudents,
  normalizeKeyword,
  searchAndSort,
  sortStudents,
} from '../src/lib/query.js';

const students = [
  { nama: 'Budi', nrp: '2026000003', nilai: 80 },
  { nama: 'Andi', nrp: '2026000002', nilai: 90 },
  { nama: 'Citra', nrp: '2026000001', nilai: 80 },
  { nama: 'Andi', nrp: '2026000010', nilai: 90 },
  { nama: 'budi', nrp: '2026000004', nilai: 70 },
];
const ids = (list) => list.map((s) => s.nrp.slice(-2));

describe('pencarian', () => {
  it('mencari berdasarkan nama tanpa membedakan huruf besar/kecil', () => {
    expect(ids(filterStudents(students, 'BUDI'))).toEqual(['03', '04']);
    expect(ids(filterStudents(students, 'cit'))).toEqual(['01']);
  });

  it('mencari berdasarkan NRP (substring)', () => {
    expect(ids(filterStudents(students, '2026000010'))).toEqual(['10']);
    expect(ids(filterStudents(students, '00000'))).toEqual(['03', '02', '01', '04']);
  });

  it('keyword kosong atau hanya spasi mengembalikan semua data (salinan)', () => {
    const all = filterStudents(students, '   ');
    expect(all).toHaveLength(5);
    expect(all).not.toBe(students);
  });

  it('merapikan spasi dan menormalisasi keyword', () => {
    expect(normalizeKeyword('  An   Di ')).toBe('an di');
    expect(normalizeKeyword(undefined)).toBe('');
  });

  it('memperlakukan karakter khusus sebagai teks biasa (bukan regex)', () => {
    expect(() => filterStudents(students, '(')).not.toThrow();
    expect(filterStudents(students, '.*')).toEqual([]);
    expect(filterStudents(students, '[')).toEqual([]);
  });

  it('menangani keyword sangat panjang dan emoji tanpa error', () => {
    expect(filterStudents(students, 'a'.repeat(5000))).toEqual([]);
    expect(filterStudents(students, '😀')).toEqual([]);
  });
});

describe('sorting dan tie-breaker', () => {
  it('nama A–Z: nama, lalu NRP', () => {
    expect(ids(sortStudents(students, 'nama-asc'))).toEqual(['02', '10', '03', '04', '01']);
  });

  it('mengikuti locale yang diberikan untuk pengurutan nama', () => {
    const names = [
      { nama: 'Åke', nrp: '3', nilai: 80 },
      { nama: 'Zoë', nrp: '2', nilai: 80 },
      { nama: 'Andi', nrp: '1', nilai: 80 },
    ];

    // en-US menempatkan Å sebelum A; sv-SE menempatkan Å setelah Z.
    expect(sortStudents(names, 'nama-asc', 'en-US').map((s) => s.nrp)).toEqual(['3', '1', '2']);
    expect(sortStudents(names, 'nama-asc', 'sv-SE').map((s) => s.nrp)).toEqual(['1', '2', '3']);
  });

  it('nama Z–A: nama terbalik, tie-breaker NRP tetap naik', () => {
    expect(ids(sortStudents(students, 'nama-desc'))).toEqual(['01', '03', '04', '02', '10']);
  });

  it('NRP ascending dan descending (numerik)', () => {
    expect(ids(sortStudents(students, 'nrp-asc'))).toEqual(['01', '02', '03', '04', '10']);
    expect(ids(sortStudents(students, 'nrp-desc'))).toEqual(['10', '04', '03', '02', '01']);
  });

  it('nilai tertinggi–terendah: nilai, lalu nama, lalu NRP', () => {
    expect(ids(sortStudents(students, 'nilai-desc'))).toEqual(['02', '10', '03', '01', '04']);
  });

  it('nilai terendah–tertinggi: nilai, lalu nama, lalu NRP', () => {
    expect(ids(sortStudents(students, 'nilai-asc'))).toEqual(['04', '03', '01', '02', '10']);
  });

  it('sorting nilai memakai angka asli, bukan teks', () => {
    const list = [{ nama: 'A', nrp: '1', nilai: 9.5 }, { nama: 'B', nrp: '2', nilai: 100 }, { nama: 'C', nrp: '3', nilai: 10 }];
    expect(sortStudents(list, 'nilai-desc').map((s) => s.nilai)).toEqual([100, 10, 9.5]);
    expect(sortStudents(list, 'nilai-asc').map((s) => s.nilai)).toEqual([9.5, 10, 100]);
  });

  it('tidak mengubah array sumber', () => {
    const before = JSON.stringify(students);
    sortStudents(students, 'nilai-desc');
    searchAndSort(students, 'andi', 'nrp-desc');
    expect(JSON.stringify(students)).toBe(before);
  });

  it('kunci sorting tidak dikenal memakai urutan default', () => {
    expect(ids(sortStudents(students, 'tidak-ada'))).toEqual(ids(sortStudents(students, DEFAULT_SORT)));
  });

  it('searchAndSort menggabungkan filter lalu sort', () => {
    expect(ids(searchAndSort(students, 'budi', 'nilai-asc'))).toEqual(['04', '03']);
  });
});