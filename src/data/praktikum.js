import { APP_CONFIG } from '../config.js';

/*
 * ============================================================================
 * Ganti isi studentsByClass dengan data manual; struktur setiap kelas adalah
 * array berisi objek { nama, nrp, nilai }
 * ============================================================================
 *
 * Contoh data manual:
 *
 *   export const studentsByClass = {
 *     A: [{ nama: 'Nama Mahasiswa', nrp: '2026000001', nilai: 85.5 }, ...],
 *     B: [...],
 *     C: [...],
 *     D: [...],
 *   };
 *
 * - nrp harus string (agar leading zero tidak hilang) dan unik di seluruh kelas.
 * - nilai harus number finite dalam rentang APP_CONFIG.rentangNilai (0–100).
 * - Jumlah data per kelas mengikuti APP_CONFIG.jumlahPerKelas (default 50).
 *
 * Generator deterministik di bawah hanya alat untuk membuat data dummy sementara.
 * Setelah data manual dimasukkan, buildDummyStudents dan helper-nya boleh dihapus.
 * Jangan memasukkan data mahasiswa asli: data di frontend bersifat publik.
 */

const NAMA_DEPAN = [
  'Adi', 'Agus', 'Ayu', 'Bagas', 'Bella', 'Budi', 'Citra', 'Dani', 'Dewi', 'Dimas',
  'Eka', 'Fajar', 'Fitri', 'Gita', 'Hadi', 'Indah', 'Joko', 'Kartika', 'Lestari', 'Maya',
  'Nanda', 'Putra', 'Rani', 'Rizki', 'Sari', 'Tri', 'Utami', 'Wahyu', 'Yoga', 'Zahra',
];
const NAMA_TENGAH = [
  'Pratama', 'Wulandari', 'Saputra', 'Kusuma', 'Permata', 'Nugroho', 'Hidayat', 'Maharani', 'Santoso', 'Ramadhan',
];
const NAMA_BELAKANG = [
  'Setiawan', 'Lestari', 'Firmansyah', 'Anggraini', 'Wijaya', 'Purnama', 'Hakim', 'Susanto', 'Rahayu', 'Prasetyo',
  'Utomo', 'Kurniawan', 'Handayani', 'Siregar', 'Nasution', 'Simanjuntak', 'Wibowo', 'Puspita', 'Mahendra', 'Fauzi',
];

const DUMMY_SEED = 20262027;

// PRNG deterministik (mulberry32): hasil sama pada setiap reload, test, dan build.
function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

// Variasi nilai: bilangan bulat, satu desimal, dua desimal, dan kelipatan 0,5 (ada nilai kembar).
function createScore(rng, index) {
  const base = 52 + rng() * 48;
  let value;
  switch (index % 4) {
    case 0:
      value = Math.round(base);
      break;
    case 1:
      value = Math.round(base * 10) / 10;
      break;
    case 2:
      value = Math.round(base * 100) / 100;
      break;
    default:
      value = Math.round(base * 2) / 2;
  }
  return Math.min(100, value);
}

export function getExpectedCount(config, classId) {
  const { jumlahPerKelas } = config;
  return typeof jumlahPerKelas === 'number' ? jumlahPerKelas : jumlahPerKelas?.[classId];
}

export function buildDummyStudents(config = APP_CONFIG) {
  const rng = createRng(DUMMY_SEED);
  const result = {};
  let sequence = 0;
  for (const classId of config.kelas) {
    const count = getExpectedCount(config, classId);
    const list = [];
    for (let i = 0; i < count; i += 1) {
      sequence += 1;
      const parts = [pick(rng, NAMA_DEPAN)];
      if (sequence % 3 !== 0) parts.push(pick(rng, NAMA_TENGAH));
      parts.push(pick(rng, NAMA_BELAKANG));
      list.push({
        nama: parts.join(' '),
        nrp: `2026${String(sequence).padStart(6, '0')}`,
        nilai: createScore(rng, sequence),
      });
    }
    result[classId] = list;
  }
  return result;
}

export const studentsByClass = buildDummyStudents();

/**
 * Memvalidasi struktur data. Pesan error hanya menyebut kelas dan nomor baris,
 * tidak pernah mengutip nama, NRP, atau nilai.
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateStudentsByClass(data, config = APP_CONFIG) {
  const errors = [];
  const { kelas, rentangNilai } = config;

  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { valid: false, errors: ['Data harus berupa objek yang berisi daftar praktikan per kelas.'] };
  }

  const keys = Object.keys(data);
  for (const id of kelas) {
    if (!keys.includes(id)) errors.push(`Kelas ${id} tidak ada pada data.`);
  }
  for (const key of keys) {
    if (!kelas.includes(key)) errors.push(`Kelas ${key} tidak dikenali.`);
  }

  let expectedTotal = 0;
  let actualTotal = 0;
  const seenNrp = new Set();

  for (const id of kelas) {
    const list = data[id];
    const expected = getExpectedCount(config, id);
    if (!Number.isInteger(expected) || expected < 0) {
      errors.push(`Jumlah praktikan Kelas ${id} pada konfigurasi tidak valid.`);
    } else {
      expectedTotal += expected;
    }
    if (!Array.isArray(list)) {
      if (keys.includes(id)) errors.push(`Data Kelas ${id} harus berupa array.`);
      continue;
    }
    actualTotal += list.length;
    if (Number.isInteger(expected) && list.length !== expected) {
      errors.push(`Kelas ${id} berisi ${list.length} data, seharusnya ${expected}.`);
    }

    list.forEach((entry, index) => {
      const where = `Kelas ${id}, baris ${index + 1}`;
      if (entry === null || typeof entry !== 'object') {
        errors.push(`${where}: entri harus berupa objek.`);
        return;
      }
      if (typeof entry.nama !== 'string' || entry.nama.trim() === '') {
        errors.push(`${where}: nama harus berupa teks yang tidak kosong.`);
      }
      if (typeof entry.nrp !== 'string' || entry.nrp.trim() === '') {
        errors.push(`${where}: NRP harus berupa string yang tidak kosong.`);
      } else if (seenNrp.has(entry.nrp)) {
        errors.push(`${where}: NRP duplikat.`);
      } else {
        seenNrp.add(entry.nrp);
      }
      if (
        typeof entry.nilai !== 'number' ||
        !Number.isFinite(entry.nilai) ||
        entry.nilai < rentangNilai.min ||
        entry.nilai > rentangNilai.max
      ) {
        errors.push(`${where}: nilai harus berupa angka antara ${rentangNilai.min} dan ${rentangNilai.max}.`);
      }
    });
  }

  if (actualTotal !== expectedTotal) {
    errors.push(`Total data ${actualTotal}, seharusnya ${expectedTotal}.`);
  }

  return { valid: errors.length === 0, errors };
}