import { APP_CONFIG } from '../config.js';

const formatters = new Map();

function getFormatter(locale) {
  if (!formatters.has(locale)) {
    formatters.set(locale, new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }));
  }
  return formatters.get(locale);
}

/**
 * Format Nilai Praktikum dan rata-rata (helper yang sama untuk keduanya).
 * Pembulatan hanya untuk tampilan; nilai asli tidak diubah.
 */
export function formatNilai(value, locale = APP_CONFIG.locale) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–';
  return getFormatter(locale).format(value);
}

/** Arithmetic mean sederhana tanpa pembobotan. Mengembalikan null untuk daftar kosong. */
export function mean(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

export function classAverage(students) {
  return mean(students.map((s) => s.nilai));
}

/** Rata-rata dari seluruh praktikan, bukan rata-rata dari rata-rata kelas. */
export function overallAverage(byClass, ids = Object.keys(byClass)) {
  return mean(ids.flatMap((id) => byClass[id].map((s) => s.nilai)));
}

export function countStudents(byClass, ids = Object.keys(byClass)) {
  return ids.reduce((total, id) => total + byClass[id].length, 0);
}