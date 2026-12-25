import { describe, expect, it } from 'vitest';
import { checkoutOpen, LEGAL, type Site, site } from './config';
import { launchProblems, pages, renderPage, sitemap } from './pages';

/** An example of a finished config. Every value is made up for the test. */
const finished: Site = {
  ...site,
  url: 'https://studio.example',
  supportEmail: 'help@studio.example',
  replyTime: 'within two working days',
  price: 'N1 a month',
  renewal: 'manual',
  aiAllowance: '10 agent tasks a month',
  checkoutUrl: 'https://pay.example/start',
  windows: { version: '0.0.1', installerUrl: 'https://files.example/Setup 0.0.1.exe', sizeMb: 100, sha256: 'a'.repeat(64), signed: false },
  legal: {
    ...site.legal,
    approved: { terms: '1 January 2030', refunds: '1 January 2030', privacy: '1 January 2030' },
    seller: { legalName: 'Example Ltd', registration: 'RC 0', address: '1 Example Road' },
    refundDays: 7,
    hostingCompany: 'Example Hosting',
    retention: { account: 'a', payments: 'b', aiUse: 'c', support: 'd' },
    serverChecked: true,
  },
};
const page = (path: string, config: Site = site, kind: 'normal' | 'drafts' = 'normal') => renderPage(path, '/app/', kind, config);

describe('going live', () => {
  it('is possible with a finished config', () => {
    expect(launchProblems(finished)).toEqual([]);
  });

  it.each(LEGAL)('is refused while %s is not approved', (id) => {
    const config = { ...finished, legal: { ...finished.legal, approved: { ...finished.legal.approved, [id]: null } } };
    expect(launchProblems(config).join()).toContain(`legal.approved.${id}`);
  });

  it('is refused while an approved page still has a gap', () => {
    const problems = launchProblems({ ...finished, legal: { ...finished.legal, seller: null, refundDays: null } }).join('\n');
    expect(problems).toContain('/terms/ still needs: legal name');
    expect(problems).toContain('/refunds/ still needs: number of days');
  });

  it('is refused for a checksum or a checkout that is not complete', () => {
    expect(launchProblems({ ...finished, windows: { ...finished.windows!, sha256: 'abc' } }).join()).toContain('windows');
    expect(launchProblems({ ...finished, price: null }).join()).toContain('checkoutUrl is set');
  });
});

describe('legal pages', () => {
  it.each(LEGAL)('%s stays out of a normal build until it is approved', (id) => {
    expect(page(id)).toContain('not published yet');
    expect(page(id)).toContain('noindex');
    expect(page(id)).not.toContain('class="wrap band prose"');
    expect(page(id, site, 'drafts')).toContain('Draft for a lawyer');
    expect(page(id, finished)).toContain('In force from 1 January 2030');
    expect(page(id, finished)).not.toContain('noindex');
  });

  it('are listed in the sitemap only when approved', () => {
    expect(sitemap({ ...site, url: 'https://studio.example' })).not.toMatch(/terms|refunds|privacy|404/);
    expect(sitemap(finished)).toContain('<loc>https://studio.example/terms/</loc>');
  });
});

describe('paying and downloading', () => {
  it('offers neither with an empty config', () => {
    const empty: Site = { ...site, price: null, checkoutUrl: null, windows: null };
    expect(page('pricing', empty)).toContain('Price to be announced');
    expect(page('pricing', empty)).toContain('not open for payment yet');
    expect(page('pricing', empty)).not.toContain('Subscribe');
    expect(page('download', empty)).not.toContain('Download for Windows</a>');
  });

  it('offers Subscribe only when everything a buyer needs to know is there', () => {
    expect(page('pricing', finished)).toContain('href="https://pay.example/start"');
    for (const gap of [{ price: null }, { aiAllowance: null }, { renewal: null }, { supportEmail: null }, { checkoutUrl: 'http://pay.example' }, { legal: { ...finished.legal, approved: { ...finished.legal.approved, refunds: null } } }]) {
      expect(checkoutOpen({ ...finished, ...gap })).toBe(false);
      expect(page('pricing', { ...finished, ...gap })).not.toContain('Subscribe');
    }
  });

  it('shows the download with its size, its checksum and the warning for an unsigned app', () => {
    const html = page('download', finished);
    expect(html).toContain('100 MB');
    expect(html).toContain('a'.repeat(64));
    expect(html).toContain('Windows protected your PC');
    expect(page('download', { ...finished, windows: { ...finished.windows!, signed: true } })).not.toContain('Windows protected your PC');
  });
});

it('keeps the new features behind one switch', () => {
  const all = (config: Site) => Object.keys(pages).map((path) => page(path, config)).join();
  expect(all({ ...site, newFeatures: false })).toContain('Vertical and square videos are not here yet');
  expect(all({ ...site, newFeatures: false })).not.toContain('vertical and square projects');
  expect(all({ ...site, newFeatures: true })).toContain('vertical and square projects');
  expect(all({ ...site, newFeatures: true })).not.toMatch(/not here yet|1920 by 1080/);
});

it('gives every page its own short title and description, one h1, and no long dashes', () => {
  const list = Object.values(pages);
  expect(new Set(list.map((p) => p.title)).size).toBe(list.length);
  expect(new Set(list.map((p) => p.description)).size).toBe(list.length);
  for (const [path, p] of Object.entries(pages)) {
    expect(p.title.length, p.title).toBeLessThanOrEqual(60);
    expect(p.description.length, p.description).toBeLessThanOrEqual(160);
    for (const config of [site, finished]) {
      const html = page(path, config, 'drafts');
      expect(html.match(/<h1/g)).toHaveLength(1);
      expect(html).not.toMatch(/[\u2013\u2014]/);
    }
  }
});
