import { defineConfig, devices } from '@playwright/test';
import { APPLE_PORT, appleUrl } from './browser-tests/mockApple.ts';

// Served from a sub-path because GitHub Pages does the same.
const url = 'http://localhost:4173/playlister/';
const preview = 'npm run preview -- --base /playlister/ --strictPort';

export default defineConfig({
  testDir: 'browser-tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `${preview} --port 4173`,
      url,
      reuseExistingServer: false,
    },
    {
      // Vite otherwise refuses a second server, in case it was started by mistake.
      command: `${preview} --port ${APPLE_PORT} --outDir dist-apple --bypass-lock`,
      url: appleUrl,
      reuseExistingServer: false,
    },
  ],
});
