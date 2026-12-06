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