interface ImportMetaEnv {
  /**
   * Signed Apple developer token, supplied at build time. It ends up in the
   * public page by design. The private key that signs it must never be here.
   */
  readonly VITE_APPLE_MUSIC_TOKEN?: string;
  /** Where the site is published. Set in vite.config.ts. */
  readonly SITE_URL: string;
}
