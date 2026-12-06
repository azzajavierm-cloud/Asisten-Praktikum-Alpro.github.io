import { defineConfig } from 'vitest/config';

// base '/' karena target berikutnya adalah user site https://xxx.github.io/
// (bukan project page di subpath repository).
export default defineConfig({
  base: '/',
  build: {
    outDir: 'dist',
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.js'],
  },
});