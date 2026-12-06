import { defineConfig, devices } from '@playwright/test';

const baseURL =
  process.env.PLAYWRIGHT_BASE_URL ??
  'http://127.0.0.1:4173/Asisten-Praktikum-Alpro.github.io/';
const runAllBrowsers = process.env.PLAYWRIGHT_ALL_BROWSERS === '1';

const projects = [
  {
    name: 'chromium',
    testIgnore: '**/mobile.spec.js',
    use: { ...devices['Desktop Chrome'], browserName: 'chromium' },
  },
];

if (runAllBrowsers) {
  projects.push(
    {
      name: 'firefox',
      testIgnore: '**/mobile.spec.js',
      use: { ...devices['Desktop Firefox'], browserName: 'firefox' },
    },
    {
      name: 'webkit',
      testIgnore: '**/mobile.spec.js',
      use: { ...devices['Desktop Safari'], browserName: 'webkit' },
    },
  );
}

projects.push({
  name: 'mobile-chromium',
  testMatch: '**/mobile.spec.js',
  use: { ...devices['Pixel 7'], browserName: 'chromium' },
});

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects,
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
