import { describe, expect, it } from 'vitest';
import { APP_CONFIG, validateAppConfig } from '../src/config.js';
import { buildDummyStudents, studentsByClass, validateStudentsByClass } from '../src/data/praktikum.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const all = () => Object.values(studentsByClass).flat();

describe('data dummy', () => {
  it('valid menurut validator', () => {
    const result = validateStudentsByClass(studentsByClass);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it('berisi kelas A–D, masing-masing sesuai konfigurasi (default 50), total 200', () => {
    expect(Object.keys(studentsByClass)).toEqual(APP_CONFIG.kelas);
    for (const id of APP_CONFIG.kelas) expect(studentsByClass[id]).toHaveLength(APP_CONFIG.jumlahPerKelas);
    expect(all()).toHaveLength(APP_CONFIG.kelas.length * APP_CONFIG.jumlahPerKelas);
    expect(all()).toHaveLength(200);
  });

  it('NRP berupa string unik; nama tidak kosong; nilai dalam rentang', () => {
    const nrps = all().map((s) => s.nrp);
    expect(new Set(nrps).size).toBe(nrps.length);
    for (const s of all()) {
      expect(typeof s.nrp).toBe('string');
      expect(s.nama.trim()).not.toBe('');
      expect(Number.isFinite(s.nilai)).toBe(true);
      expect(s.nilai).toBeGreaterThanOrEqual(0);
      expect(s.nilai).toBeLessThanOrEqual(100);
    }
  });

  it('memiliki variasi nilai (bulat, desimal, dan nilai kembar)', () => {
    const values = all().map((s) => s.nilai);
    expect(values.some((v) => Number.isInteger(v))).toBe(true);
    expect(values.some((v) => !Number.isInteger(v))).toBe(true);
    expect(new Set(values).size).toBeLessThan(values.length);
  });

  it('deterministik: generator menghasilkan data yang sama setiap kali', () => {
    expect(buildDummyStudents()).toEqual(buildDummyStudents());
    expect(buildDummyStudents()).toEqual(studentsByClass);
  });
});

describe('validasi data invalid', () => {
  const invalid = (mutate) => {
    const data = clone(studentsByClass);
    mutate(data);
    return validateStudentsByClass(data);
  };

  it('jumlah data salah', () => {
    const result = invalid((d) => d.A.pop());
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('kelas hilang atau berlebih', () => {
    expect(invalid((d) => delete d.D).valid).toBe(false);
    expect(invalid((d) => { d.E = []; }).valid).toBe(false);
  });

  it('NRP duplikat, tanpa membocorkan nilai NRP pada pesan', () => {
    const result = invalid((d) => { d.B[0].nrp = d.A[0].nrp; });
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).not.toContain(studentsByClass.A[0].nrp);
  });

  it('tipe data salah', () => {
    expect(invalid((d) => { d.A[0].nrp = 2026000001; }).valid).toBe(false);
    expect(invalid((d) => { d.A[0].nama = '   '; }).valid).toBe(false);
    expect(invalid((d) => { d.A[0].nilai = '85'; }).valid).toBe(false);
    expect(invalid((d) => { d.A[0].nilai = NaN; }).valid).toBe(false);
    expect(invalid((d) => { d.A[0] = null; }).valid).toBe(false);
  });

  it('nilai di luar rentang 0–100', () => {
    expect(invalid((d) => { d.A[0].nilai = 100.01; }).valid).toBe(false);
    expect(invalid((d) => { d.A[0].nilai = -1; }).valid).toBe(false);
  });

  it('struktur bukan objek', () => {
    expect(validateStudentsByClass(null).valid).toBe(false);
    expect(validateStudentsByClass([]).valid).toBe(false);
  });
});

describe('validasi mengikuti konfigurasi', () => {
  const entry = (n) => ({ nama: `Nama ${n}`, nrp: `900${n}`, nilai: 80 });

  it('menerima ukuran kelas berbeda bila dikonfigurasi per kelas', () => {
    const config = { ...APP_CONFIG, kelas: ['A', 'B'], jumlahPerKelas: { A: 1, B: 2 } };
    expect(validateStudentsByClass({ A: [entry(1)], B: [entry(2), entry(3)] }, config).valid).toBe(true);
    expect(validateStudentsByClass({ A: [entry(1)], B: [entry(2)] }, config).valid).toBe(false);
  });
});

describe('validasi konfigurasi aplikasi', () => {
  it('menerima konfigurasi default', () => {
    expect(validateAppConfig(APP_CONFIG)).toEqual({ valid: true, errors: [] });
  });

  it('menolak konfigurasi kosong atau bukan objek', () => {
    expect(validateAppConfig(null).valid).toBe(false);
    expect(validateAppConfig([]).valid).toBe(false);
  });

  it('menolak locale yang tidak valid dan rentang nilai terbalik', () => {
    const config = {
      ...APP_CONFIG,
      locale: 'not_a_locale',
      rentangNilai: { min: 100, max: 0 },
    };
    const result = validateAppConfig(config);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Properti locale bukan locale yang didukung.');
    expect(result.errors).toContain('rentangNilai harus memiliki min dan max berupa angka finite, dengan min tidak melebihi max.');
  });

  it('menolak kelas kosong, duplikat, atau jumlah per kelas tidak lengkap', () => {
    const config = {
      ...APP_CONFIG,
      kelas: ['A', 'A'],
      jumlahPerKelas: { A: 2, B: -1 },
    };
    expect(validateAppConfig(config).valid).toBe(false);
  });

  it('menolak properti identitas kosong', () => {
    const config = { ...APP_CONFIG, namaSitus: '  ' };
    expect(validateAppConfig(config).valid).toBe(false);
  });
});
