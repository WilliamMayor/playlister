import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * Where the site is published, ending in a slash. Only the link preview in
 * index.html uses it, as %SITE_URL%. Everything else is relative.
 */
const siteUrl = 'https://playlister.williammayor.co.uk/';

export default defineConfig({
  // Relative asset URLs, so one build works at any path, such as
  // https://<user>.github.io/playlister/.
  base: './',
  define: { 'import.meta.env.SITE_URL': JSON.stringify(siteUrl) },
  plugins: [react()],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
  },
});
