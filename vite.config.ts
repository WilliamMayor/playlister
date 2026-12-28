import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Where the site is published, ending in a slash. The link preview in
 * index.html uses it, as %SITE_URL%, and so does the page shown inside another
 * site. Everything else is relative.
 */
const siteUrl = 'https://playlister.williammayor.co.uk/';

/**
 * All the page may load or contact, so that bad code couldn't send her Apple
 * sign-in to another site. The browser refuses anything else. *.apple.com
 * includes names with more parts, such as aod-ssl.itunes.apple.com.
 */
const securityPolicy = [
  "default-src 'none'",
  // MusicKit, and the player it fetches when music starts.
  "script-src 'self' https://js-cdn.music.apple.com",
  // That player runs part of itself as a worker made from a blob.
  'worker-src blob:',
  // The second is where Apple keeps the FairPlay certificate, which Safari
  // needs to play whole songs.
  'connect-src https://*.apple.com https://s.mzstatic.com',
  'media-src blob: https://*.apple.com',
  // Covers. Those of her own playlists can come from *.blobstore.apple.com.
  "img-src 'self' data: https://*.mzstatic.com https://*.apple.com",
  // MusicKit adds a <style> element for its own windows.
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/**
 * Puts the policy in the page, as GitHub Pages can't send it as a header. Only
 * in builds, because the dev server needs inline scripts and a websocket.
 */
const addSecurityPolicy: Plugin = {
  name: 'security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: securityPolicy,
      },
      // It only covers what comes after it.
      injectTo: 'head-prepend',
    },
  ],
};

export default defineConfig({
  // Relative asset URLs, so one build works at any path, such as
  // https://<user>.github.io/playlister/.
  base: './',
  define: { 'import.meta.env.SITE_URL': JSON.stringify(siteUrl) },
  plugins: [react(), addSecurityPolicy],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
  },
});
