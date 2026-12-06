# Asisten Praktikum Alpro

Website statis untuk demonstrasi pengelolaan nilai praktikum. Data yang digunakan saat ini adalah data dummy sintetis.

## Persyaratan

- Node.js 20 atau versi yang kompatibel dengan proyek
- npm

## Menjalankan proyek secara lokal

1. Clone repository dan masuk ke folder proyek.
2. Instal dependensi:
   ```bash
   npm ci
   ```
3. Jalankan server pengembangan Vite:
   ```bash
   npm run dev
   ```
4. Buka alamat lokal yang ditampilkan di terminal.

## Menjalankan pemeriksaan dan build

Jalankan pengujian:

```bash
npm test
```

Buat build produksi:

```bash
npm run build
```

Untuk melihat hasil build secara lokal:

```bash
npm run preview
```

## Deployment ke GitHub Pages

Deployment dikelola oleh GitHub Actions melalui workflow `.github/workflows/pages.yml`.

- Workflow berjalan otomatis ketika ada push ke branch `main`, atau dapat dijalankan manual melalui tab **Actions**.
- Workflow menginstal dependensi, menjalankan test, membangun aplikasi, lalu menerbitkan folder `dist` ke GitHub Pages.
- Pastikan **Settings → Pages → Build and deployment → Source** diatur ke **GitHub Actions**.
- Perubahan dari branch lain akan diterbitkan setelah digabungkan ke `main`.

## Catatan

- Jangan menyimpan data mahasiswa sebenarnya di frontend statis ini. Berkas JavaScript yang dikirim ke browser dapat dilihat dan diunduh oleh pengunjung.
- Gunakan data dummy untuk demonstrasi. Data riil memerlukan backend, autentikasi, dan otorisasi.
