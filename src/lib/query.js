import { APP_CONFIG } from '../config.js';

export const DEFAULT_SORT = 'nama-asc';

export const SORT_OPTIONS = Object.freeze([
  { value: 'nama-asc', label: 'Nama A–Z' },
  { value: 'nama-desc', label: 'Nama Z–A' },
  { value: 'nrp-asc', label: 'NRP ascending' },
  { value: 'nrp-desc', label: 'NRP descending' },
  { value: 'nilai-desc', label: 'Nilai tertinggi–terendah' },
  { value: 'nilai-asc', label: 'Nilai terendah–tertinggi' },
]);

export function isValidSort(value) {
  return SORT_OPTIONS.some((option) => option.value === value);
}

export function getSortLabel(value) {
  return (SORT_OPTIONS.find((option) => option.value === value) ?? SORT_OPTIONS[0]).label;
}

/** Trim, rapikan spasi berulang, normalisasi Unicode NFC, dan ubah ke huruf kecil. */
export function normalizeKeyword(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Pencarian substring Nama atau NRP (teks biasa, bukan regex). Mengembalikan salinan baru. */
export function filterStudents(students, query) {
  const keyword = normalizeKeyword(query);
  if (keyword === '') return students.slice();
  return students.filter(
    (s) => normalizeKeyword(s.nama).includes(keyword) || normalizeKeyword(s.nrp).includes(keyword),
  );
}

const collators = new Map();

function getCollator(locale) {
  if (!collators.has(locale)) {
    collators.set(locale, new Intl.Collator(locale, { numeric: true, sensitivity: 'base' }));
  }
  return collators.get(locale);
}

function createComparators(locale) {
  const collator = getCollator(locale);
  const byNama = (a, b) => collator.compare(a.nama, b.nama);
  const byNrp = (a, b) => collator.compare(a.nrp, b.nrp);
  const byNilai = (a, b) => a.nilai - b.nilai; // nilai numerik asli, bukan teks hasil format
  const reverse = (cmp) => (a, b) => cmp(b, a);
  const chain = (...cmps) => (a, b) => {
    for (const cmp of cmps) {
      const result = cmp(a, b);
      if (result !== 0) return result;
    }
    return 0;
  };

  /*
   * Tie-breaker deterministik. Arah tie-breaker SELALU ascending (nama A–Z, NRP naik)
   * dan tidak ikut terbalik pada mode descending:
   *   - sorting nama  : nama, lalu NRP
   *   - sorting NRP   : NRP, lalu nama
   *   - sorting nilai : nilai, lalu nama, lalu NRP
   */
  return {
    'nama-asc': chain(byNama, byNrp),
    'nama-desc': chain(reverse(byNama), byNrp),
    'nrp-asc': chain(byNrp, byNama),
    'nrp-desc': chain(reverse(byNrp), byNama),
    'nilai-asc': chain(byNilai, byNama, byNrp),
    'nilai-desc': chain(reverse(byNilai), byNama, byNrp),
  };
}

/** Mengurutkan salinan dengan locale konfigurasi; array sumber tidak pernah diubah. */
export function sortStudents(students, sortKey = DEFAULT_SORT, locale = APP_CONFIG.locale) {
  const comparators = createComparators(locale);
  const comparator = comparators[sortKey] ?? comparators[DEFAULT_SORT];
  return students.slice().sort(comparator);
}

export function searchAndSort(students, query, sortKey = DEFAULT_SORT, locale = APP_CONFIG.locale) {
  return sortStudents(filterStudents(students, query), sortKey, locale);
}
