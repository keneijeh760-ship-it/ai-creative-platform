/**
 * Everything on the site that depends on a decision or a release. Change it here and every page follows.
 * `null` means "not decided" or "not available", and the pages say so in words instead of showing a dead button.
 * docs/web/LAUNCH_CHECKLIST.md lists what the owner must supply. `pnpm --filter @acp/site build:live` refuses to build until it is all here.
 */
export interface Site {
  name: string;
  url: string | null;
  supportEmail: string | null;
  replyTime: string | null;
  price: string | null;
  renewal: 'automatic' | 'manual' | null;
  aiAllowance: string | null;
  checkoutUrl: string | null;
  windows: { version: string; installerUrl: string; sizeMb: number; sha256: string; signed: boolean } | null;
  newFeatures: boolean;
  aiCompanies: string[];
  legal: {
    /** The date a lawyer approved the page, such as '10 January 2027'. `null` is a draft, which a normal build leaves out. */
    approved: { terms: string | null; refunds: string | null; privacy: string | null };
    seller: { legalName: string; address: string } | null;
    refundDays: number | null;
    paymentCompany: string;
    hostingCompany: string | null;
    retention: { account: string; payments: string; aiUse: string; support: string } | null;
    serverChecked: boolean;
  };
}

export const site: Site = {
  name: 'ClipAide',
  /** The final address, such as 'https://example.com'. Adds canonical links, a sitemap and the share picture. */
  url: 'https://clipaide.app',
  /** Shown on the support page and in the three legal pages. */
  supportEmail: 'support@clipaide.app',
  /** A promise about answers that you can keep, such as 'within two working days'. */
  replyTime: 'within two working days',

  /** The price of the plan with AI, as customers should read it: 'N5,000 a month'. */
  price: 'N5,200 a month',
  /** 'automatic' when the card is charged again each period, 'manual' when the customer pays again by hand. It must match the checkout. */
  renewal: 'automatic',
  /** The limit on AI use in the paid plan, in words a customer can check: '100 agent tasks a month'. It must match the server. */
  aiAllowance: 'about 500 requests to the assistant a month',
  /** Where Subscribe leads. The button also needs a price, an AI limit and three approved legal pages. */
  checkoutUrl: null,

  /** Set once an installer that needs nothing else has been built, tested on a clean computer and uploaded. */
  windows: {
    version: '0.2.1',
    installerUrl: 'https://github.com/keneijeh760-ship-it/ai-creative-platform/releases/download/beta-0.2.1/ClipAide-Setup-0.2.1-x64.exe',
    sizeMb: 242,
    sha256: '904c7b544ff94b0ccc6cb919246c30fb5f699934e48ef0d8982a03ed595fc6b8',
    signed: false,
  },

  /** The one switch for the work of 25 December 2026: vertical and square video, caption editing and the installer. Turn it on after merging and testing all three. */
  newFeatures: true,

  /** Who receives what is sent when AI is on. Keep it equal to the models the app and the server really use. */
  aiCompanies: ['OpenRouter', 'OpenAI', 'Anthropic'],

  legal: {
    approved: { terms: null, refunds: null, privacy: null },
    seller: { legalName: 'LIPAID', address: 'Lagos, Nigeria' },
    /** Days in which a customer can ask for the money back for any reason. */
    refundDays: 7,
    paymentCompany: 'Paystack',
    hostingCompany: 'Cloudflare',
    /** How long each kind of record is kept, such as 'until you close the account, then 30 days'. */
    retention: null,
    /** Set to true after someone has compared the privacy page with what the finished server stores and logs. */
    serverChecked: true,
  },
};

/** Measured from the production build of apps/web, gzip compressed. `pnpm --filter @acp/site build` checks it. */
export const EDITOR_DOWNLOAD_MB = 0.5;

/** A normal build leaves unapproved legal pages out. 'drafts' shows them for review, 'live' refuses to build while anything is missing. */
export type BuildKind = 'normal' | 'drafts' | 'live';

export const LEGAL = ['terms', 'refunds', 'privacy'] as const;
export type LegalId = (typeof LEGAL)[number];

/** Taking money needs a price, a stated limit, someone to write to and approved terms, so the button waits for all of them. */
export const checkoutOpen = (s: Site): boolean =>
  Boolean(s.checkoutUrl?.startsWith('https://') && s.price && s.aiAllowance && s.renewal && s.supportEmail && LEGAL.every((id) => s.legal.approved[id]));

/** What still stands between this config and a public site. */
export function missingForLaunch(s: Site): string[] {
  const { legal, windows } = s;
  return [
    /^https:\/\/[^/]+$/.test(s.url ?? '') ? null : 'url: the final https address, without a slash at the end',
    s.supportEmail ? null : 'supportEmail',
    ...LEGAL.map((id) => (legal.approved[id] ? null : `legal.approved.${id}: a lawyer has not approved this page`)),
    s.checkoutUrl && !checkoutOpen(s) ? 'checkoutUrl is set, but price, renewal, aiAllowance or an approved legal page is missing, or it is not https' : null,
    windows && !(windows.installerUrl.startsWith('https://') && /^[0-9a-f]{64}$/i.test(windows.sha256) && windows.sizeMb > 0)
      ? 'windows: needs an https address, a size and a SHA-256 checksum of 64 characters'
      : null,
  ].filter((problem) => problem !== null);
}
