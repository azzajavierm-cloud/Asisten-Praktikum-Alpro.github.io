import { describe, expect, it } from 'vitest';
import { classAverage, formatNilai, mean, overallAverage } from '../src/lib/academic.js';

describe('formatNilai', () => {
  it('menampilkan bilangan bulat tanpa desimal', () => {
    expect(formatNilai(85)).toBe('85');
    expect(formatNilai(100)).toBe('100');
    expect(formatNilai(0)).toBe('0');
  });

  it('menampilkan satu desimal dengan koma (id-ID)', () => {
    expect(formatNilai(85.5)).toBe('85,5');
  });

  it('menampilkan dua desimal', () => {
    expect(formatNilai(85.25)).toBe('85,25');
  });

  it('membulatkan lebih dari dua desimal hanya untuk tampilan', () => {
    const raw = 85.256;
    expect(formatNilai(raw)).toBe('85,26');
    expect(raw).toBe(85.256);
  });

  it('tidak pernah menampilkan NaN atau Infinity', () => {
    for (const bad of [NaN, Infinity, -Infinity, null, undefined, '85']) {
      const text = formatNilai(bad);
      expect(text).toBe('–');
      expect(text).not.toMatch(/NaN|Infinity/);
    }
  });
});

describe('rata-rata', () => {
  it('menghitung rata-rata kelas (arithmetic mean sederhana)', () => {
    expect(classAverage([{ nilai: 80 }, { nilai: 90 }])).toBe(85);
  });

  it('mengembalikan null untuk daftar kosong, bukan NaN', () => {
    expect(mean([])).toBeNull();
    expect(classAverage([])).toBeNull();
  });

  it('menghitung rata-rata keseluruhan dari seluruh praktikan, bukan rata-rata dari rata-rata kelas', () => {
    const byClass = {
      A: [{ nilai: 100 }],
      B: [{ nilai: 0 }, { nilai: 0 }, { nilai: 0 }],
    };
    expect(overallAverage(byClass)).toBe(25); // rata-rata dari rata-rata kelas akan menghasilkan 50
  });
});