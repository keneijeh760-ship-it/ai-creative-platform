/**
 * Everything on the site that depends on a decision or a release. Change it here and every page follows.
 * `null` means "not decided" or "not available", and the pages say so in words instead of showing a dead button.
 */
export const site = {
  name: 'Creative Studio',
  /** The final address, such as 'https://example.com'. Adds canonical links, a sitemap and share pictures. */
  url: null as string | null,
  /** Shown on the privacy page. Required before launch. */
  contactEmail: null as string | null,
  /** Set once an installer has been built, tested on a clean computer and uploaded. */
  windows: null as { version: string; installerUrl: string; sizeMb: number; sha256: string } | null,
  /** Set once prices are decided. */
  plans: null as { name: string; price: string; terms: string; includes: string[] }[] | null,
  /** Take this off after the owner has read and approved the privacy page. */
  privacyIsDraft: true,
  privacyUpdated: '25 December 2026',
};

/** Measured from the production build of apps/web, gzip compressed. `pnpm --filter @acp/site build` checks it. */
export const EDITOR_DOWNLOAD_MB = 0.5;
