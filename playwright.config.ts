import { defineConfig, devices } from '@playwright/test';

// Served from a sub-path because GitHub Pages does the same.
const url = 'http://localhost:4173/playlister/';

export default defineConfig({
  testDir: 'browser-tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run preview -- --base /playlister/ --port 4173 --strictPort',
    url,
    reuseExistingServer: false,
  },
});
