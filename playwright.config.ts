import { defineConfig, devices } from '@playwright/test';

// Served from a sub-path because GitHub Pages does the same.
const demoUrl = 'http://localhost:4173/playlister/';
/** Built with a made-up Apple token. See `build:tests` in package.json. */
const appleUrl = 'http://localhost:4174/playlister/';
// Vite otherwise refuses a second server for one project. These two serve
// different folders on different ports.
const preview =
  'npm run preview -- --bypass-lock --strictPort --base /playlister/';
const chrome = devices['Desktop Chrome'];

export default defineConfig({
  testDir: 'browser-tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { trace: 'retain-on-failure' },
  projects: [
    {
      name: 'demo only',
      testIgnore: '*.apple.spec.ts',
      use: { ...chrome, baseURL: demoUrl },
    },
    {
      name: 'mocked Apple Music',
      testMatch: '*.apple.spec.ts',
      use: { ...chrome, baseURL: appleUrl },
    },
  ],
  webServer: [
    {
      command: `${preview} --port 4173`,
      url: demoUrl,
      reuseExistingServer: false,
    },
    {
      command: `${preview} --port 4174 --outDir dist-mock-apple`,
      url: appleUrl,
      reuseExistingServer: false,
    },
  ],
});
