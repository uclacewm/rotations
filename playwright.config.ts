import { defineConfig, devices } from '@playwright/test';

// Browser tests run against the production build. Supabase is mocked in each
// test (tests/e2e/mock-supabase.ts) so the live database is never touched.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4173/rotations/', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/rotations/',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
