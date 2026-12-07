# Provicom Stage 4A — Hybrid data foundation

## Keputusan arsitektur

- GitHub Pages tetap menyajikan frontend Vite yang ada.
- Google Spreadsheet menjadi antarmuka input nilai bagi staf.
- Supabase PostgreSQL menjadi sumber data resmi (source of truth).
- Spreadsheet tidak dipublikasikan ke web dan tidak diakses langsung oleh browser mahasiswa.
- Integrasi berikutnya memakai endpoint server-side (Supabase Edge Function atau backend tepercaya) untuk validasi, impor, dan pencatatan batch.
- Nilai bersifat private: mahasiswa hanya boleh membaca nilai miliknya; staf hanya kelas yang ditugaskan; admin memiliki akses administratif.

## Data flow

1. Staf mengisi spreadsheet privat menggunakan template `docs/templates/grade-import-template.csv`.
2. Integrasi server mengambil/menerima baris spreadsheet dan memvalidasi semester, kelas, NRP, komponen penilaian, serta rentang nilai.
3. Baris valid masuk ke batch impor dengan status `received`, lalu `validated`.
4. Setelah validasi batch berhasil, server melakukan upsert ke `students`, `enrollments`, dan `grades` dalam transaksi. Foreign key komposit memastikan nilai hanya terhubung ke mahasiswa yang terdaftar pada kelas dari komponen penilaian tersebut.
5. Perubahan nilai dicatat otomatis pada `grade_audit_log` (nilai lama/baru, operasi, waktu, dan pengguna yang terautentikasi bila tersedia).
6. Batch dicatat sebagai `applied` atau `rejected`. Frontend membaca data melalui API terautentikasi, bukan file statis.

## Kontrak kolom spreadsheet

Satu baris mewakili satu nilai untuk satu mahasiswa pada satu komponen penilaian.

| Kolom | Wajib | Aturan |
|---|---|---|
| semester_code | Ya | Kode semester stabil, mis. `2026-GANJIL` |
| class_code | Ya | Kode kelas, mis. `A` |
| student_number | Ya | NRP sebagai teks; jangan konversi ke angka |
| full_name | Ya | Nama sesuai data akademik |
| assessment_code | Ya | Kode komponen yang sudah didaftarkan, mis. `TUGAS-01` |
| score | Ya | Angka finite; 0 sampai max_score komponen |
| source_row_key | Disarankan | Kunci baris stabil untuk pelacakan impor |

Jangan menambahkan token, password, API key, atau data autentikasi ke spreadsheet.

## Aturan impor wajib

- Validasi seluruh batch sebelum menulis data apa pun (all-or-nothing).
- Tolak NRP kosong, NRP numerik, nama kosong, kode kelas/semester/assessment tidak dikenal, nilai bukan angka, nilai di bawah 0 atau melebihi max_score.
- Tolak duplikasi kombinasi `semester_code + class_code + student_number + assessment_code` di dalam satu batch.
- Upsert harus idempotent: mengirim batch yang sama dua kali tidak membuat nilai duplikat.
- Jangan menghapus nilai yang tidak ada dalam batch; impor parsial tidak boleh dianggap sebagai pengganti seluruh daftar nilai.
- Catat siapa yang memulai impor, waktu, jumlah baris, dan status; jangan menulis nama/NRP/nilai mentah ke log aplikasi.
- Perubahan nilai dicatat oleh trigger database ke `grade_audit_log`; tabel audit tidak memiliki policy akses browser.
- Untuk impor terotomasi, identitas aktor harus diteruskan secara aman oleh backend (jangan menerima `changed_by` dari payload spreadsheet).

## Security boundaries

- Tidak ada policy untuk role `anon`.
- RLS diaktifkan pada seluruh tabel.
- Helper otorisasi `SECURITY DEFINER` berada di schema `private` yang tidak diekspos melalui Data API; eksekusinya dicabut dari `PUBLIC` dan `anon`, lalu diberikan terbatas kepada `authenticated` untuk evaluasi RLS.
- Fungsi trigger audit tidak dapat dipanggil langsung melalui API.
- Profil dan penugasan staf harus diprovisikan oleh administrator tepercaya; pengguna tidak boleh mengubah role sendiri.
- Hak akses tabel diberikan eksplisit: `authenticated` hanya mendapat SELECT pada tabel baca; RLS membatasi baris yang terlihat. Tidak ada hak tulis untuk browser.
- `service_role` mendapat hak pengelolaan tabel hanya untuk backend tepercaya; key-nya tidak pernah dikirim ke browser.
- Default privileges untuk tabel, sequence, dan fungsi baru di schema `public` dicabut dari `PUBLIC`, `anon`, `authenticated`, dan `service_role`; akses objek baru harus diberikan secara eksplisit.
- Supabase service-role key hanya berada di secret server-side dan tidak pernah berada di Vite env yang berawalan `VITE_`, GitHub Pages, repository, atau Google Sheet.
- Google Sheet harus dibatasi ke akun staf yang berwenang.
- Jangan gunakan Publish to web untuk spreadsheet nilai.

## Batas Stage 4A

Stage ini hanya menambahkan rancangan skema, RLS dasar, dan kontrak impor. Migration belum dijalankan ke proyek Supabase mana pun dan belum ada data mahasiswa asli yang diimpor. Endpoint sinkronisasi, autentikasi aplikasi, provisioning akun, dan UI admin dikerjakan pada tahap berikutnya setelah kredensial/infrastruktur disiapkan dengan aman.

## Apply migration

Gunakan proyek Supabase milik organisasi/laboratorium. Tinjau migration terlebih dahulu, lalu jalankan melalui Supabase CLI atau SQL Editor sebagai administrator proyek. Jangan menempelkan service-role key atau password database ke chat atau repository.
