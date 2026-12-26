# Before the website goes live

Every decision sits in `apps/site/src/config.ts`. Fill in a value there and all pages follow.

## Three builds

| Command | What it does |
|---|---|
| `pnpm --filter @acp/site build` | The normal build. A legal page without an approval date shows "This page is not published yet" and search engines are told to skip it. |
| `pnpm --filter @acp/site build:drafts` | A copy for the lawyer in `dist-drafts`, with a red bar on every page. Search engines are kept out. Do not upload it as the site. |
| `pnpm --filter @acp/site build:live` | The build for the public site. It stops with a list while anything below under "Needed to go live" is missing. Deployment should use only this one. |

All three need `pnpm --filter @acp/web build` first.

## What the owner must supply

**Needed to go live**

| Detail | Setting |
|---|---|
| Final web address. Projects in the browser belong to the address, so it cannot change later without people losing sight of them. | `url` |
| Support email that someone reads | `supportEmail` |
| Legal name, registration number and address of the seller | `legal.seller` |
| Price and period, as customers should read it | `price` |
| Does the plan renew by itself? | `renewal` |
| Limit on AI use, the same as on the server | `aiAllowance` |
| Days in which a customer gets the money back for any reason | `legal.refundDays` |
| Company that hosts the site | `legal.hostingCompany` |
| How long accounts, payment records, AI use and support email are kept | `legal.retention` |
| Someone has compared the privacy page with what the finished server stores and logs | `legal.serverChecked` |
| A lawyer has approved the terms, refund policy and privacy policy, each with a date | `legal.approved` |

**To open payment**

- Checkout address: `checkoutUrl`. Subscribe appears only when the price, limit, renewal, support email and all three approvals are there too.

**To open the download**

- Version, address, size, SHA-256 checksum and whether it is signed: `windows`. Test the installer on a clean Windows computer first. It must not need FFmpeg or anything else from the user.

**After merging the work of 25 December 2026**

- `newFeatures`: one switch for vertical and square video, caption editing and the installer. Test all three first and compare the words in `NEW_FEATURES` (`src/pages.tsx`), `limits` (`src/parts.tsx`) and `src/support.tsx` with what was merged.
- `aiCompanies`: must name every company that receives requests from the app or the server.

**Optional**

- How fast support answers: `replyTime`.

**Promises in the text to confirm**

- When the AI limit is reached, AI stops and nobody is charged more.
- When a plan ends, the editor and all projects keep working.
- A price change is announced by email before it applies.
- Refunds after the first days in the cases listed in the refund policy.
- The app shows a list of the licences of software from others.

## The legal drafts

`apps/site/src/legal.tsx` holds the terms, refund policy and privacy policy. **They are drafts. Nobody with legal training has read them.** They describe what the software did on 25 December 2026, from `docs/ai/HARNESS.md`, `docs/web/AI_PROXY.md` and the code.

One point goes further than those two documents: the edit assistant also sends small still pictures from clips when AI is on (`packages/ui/src/editor/AssistantPanel.tsx`). They can show faces, so the privacy page says it.

### Questions for the lawyer

1. Are the legal grounds right? The page uses contract, consent, legal duty and legitimate interest (Nigeria Data Protection Act 2023, sections 25 to 27).
2. On what basis may requests go to companies in the United States (sections 41 to 43)? The Act asks us to record the basis. The draft relies on the contract with the user and on those companies' terms.
3. Do we count as a data controller of major importance (section 44)? That decides about registration, a data protection officer and audits. Is an impact assessment needed (section 28)?
4. The 2025 directive (GAID) asks for a privacy notice on the home page, inside the software and before installation. The site links to the policy at the foot of every page and asks for no cookies. Is that enough? The app has no privacy page of its own yet.
5. Footage shows other people. Is the split of duties between us and an editor who works for a client correct, and do those customers need a processing agreement?
6. Do the refund and liability parts fit the Federal Competition and Consumer Protection Act 2018?
7. Customers abroad: what do we need for the EU and UK, such as a representative, the 14 day right to cancel, a cancel button and sales tax? Is it safer to sell only in Nigeria during the beta?
8. Is an age limit of 18 for the paid plan enough, or must we check age (section 31)?
9. Which agreements must be signed with the payment, hosting and AI companies before launch (section 29)?
10. FFmpeg, H.264 and AAC licences for the Windows app. Section 10 of the research plan has the details.

## The host

- Serve `404.html` for unknown addresses, with status 404. Cloudflare Pages and Netlify do this by themselves. Other servers need it set.
- `_headers` is read by Cloudflare Pages and Netlify only.
