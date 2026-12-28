import { test as base, expect } from '@playwright/test';

export { expect, type Locator, type Page } from '@playwright/test';

interface Fixtures {
  /**
   * What the page's security policy has refused, such as
   * "img-src https://example.com/a.png". Any left at the end fail the test, so
   * one that causes them on purpose must empty this.
   */
  refused: string[];
}

/** Playwright's own, but fails if the page's security policy refuses anything. */
export const test = base.extend<Fixtures>({
  refused: [
    async ({ context }, use) => {
      const refused: string[] = [];
      await context.exposeFunction('tellRefused', (what: string) => {
        refused.push(what);
      });
      await context.addInitScript(() => {
        const { tellRefused } = window as unknown as {
          tellRefused: (what: string) => void;
        };
        document.addEventListener('securitypolicyviolation', (event) =>
          tellRefused(`${event.effectiveDirective} ${event.blockedURI}`),
        );
      });
      await use(refused);
      expect(refused, 'refused by the security policy').toEqual([]);
    },
    { auto: true },
  ],
});
