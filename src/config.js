// Konfigurasi identitas, locale, rentang nilai, daftar kelas, dan jumlah praktikan per kelas.
// Angka 50 (per kelas) dan 200 (total) hanya nilai default dari konfigurasi ini;
// UI, validasi, dan test tidak menuliskannya langsung.
export const APP_CONFIG = Object.freeze({
  namaSitus: 'Provicom',
  namaPraktikum: 'Praktikum Algoritma dan Pemrograman 1',
  laboratorium: 'Lab Pemrograman dan Komputasi Visual — Matematika',
  periode: 'Semester Ganjil 2026/2027',
  deskripsi:
    'Lihat Nilai Praktikum setiap kelas. Pilih salah satu kelas di bawah untuk membuka daftar praktikan.',
  locale: 'id-ID',
  rentangNilai: Object.freeze({ min: 0, max: 100 }),
  kelas: Object.freeze(['A', 'B', 'C', 'D']),
  // Satu angka untuk semua kelas, atau objek per kelas, misalnya { A: 48, B: 50, C: 47, D: 52 }.
  jumlahPerKelas: 50,
});

/**
 * Memvalidasi kontrak konfigurasi sebelum dipakai oleh generator data atau UI.
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateAppConfig(config) {
  const errors = [];
  if (config === null || typeof config !== 'object' || Array.isArray(config)) {
    return { valid: false, errors: ['Konfigurasi harus berupa objek.'] };
  }

  for (const key of ['namaSitus', 'namaPraktikum', 'laboratorium', 'periode', 'deskripsi']) {
    if (typeof config[key] !== 'string' || config[key].trim() === '') {
      errors.push(`Properti ${key} harus berupa teks yang tidak kosong.`);
    }
  }

  if (typeof config.locale !== 'string' || config.locale.trim() === '') {
    errors.push('Properti locale harus berupa kode locale yang tidak kosong.');
  } else {
    try {
      new Intl.NumberFormat(config.locale);
    } catch {
      errors.push('Properti locale bukan locale yang didukung.');
    }
  }

  const range = config.rentangNilai;
  if (
    range === null ||
    typeof range !== 'object' ||
    !Number.isFinite(range.min) ||
    !Number.isFinite(range.max) ||
    range.min > range.max
  ) {
    errors.push('rentangNilai harus memiliki min dan max berupa angka finite, dengan min tidak melebihi max.');
  }

  const classes = config.kelas;
  if (
    !Array.isArray(classes) ||
    classes.length === 0 ||
    classes.some((id) => typeof id !== 'string' || id.trim() === '') ||
    new Set(classes).size !== classes.length
  ) {
    errors.push('kelas harus berupa array berisi ID kelas unik yang tidak kosong.');
  }

  const counts = config.jumlahPerKelas;
  if (Number.isInteger(counts) && counts >= 0) {
    // Satu jumlah yang sama berlaku untuk seluruh kelas.
  } else if (counts !== null && typeof counts === 'object' && !Array.isArray(counts) && Array.isArray(classes)) {
    for (const id of classes) {
      if (!Number.isInteger(counts[id]) || counts[id] < 0) {
        errors.push(`jumlahPerKelas untuk kelas ${id} harus berupa bilangan bulat nonnegatif.`);
      }
    }
    for (const id of Object.keys(counts)) {
      if (!classes.includes(id)) errors.push(`jumlahPerKelas memuat kelas yang tidak dikenal: ${id}.`);
    }
  } else {
    errors.push('jumlahPerKelas harus berupa bilangan bulat nonnegatif atau objek jumlah per kelas.');
  }

  return { valid: errors.length === 0, errors };
}
