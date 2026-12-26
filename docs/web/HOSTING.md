# Free hosting for the website and the web editor

Read on 25 December 2026. Nothing has been deployed and no account was opened. Terms change, so check the linked pages again on the day you publish.

## Recommendation

Use Cloudflare Pages. The whole product is one folder of static files (`apps/site/dist`, with the editor inside it at `/app/`), and of the hosts below it is the only one where the published free limits do not get in the way of a business site with real traffic.

| Host | Business use on the free plan | Published free limits | What it means for us |
| --- | --- | --- | --- |
| [Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/) | The limits page and the [CDN terms](https://www.cloudflare.com/service-specific-terms-application-services/) state no ban. I did not find a sentence that expressly allows it. | 500 builds a month, 20,000 files, 25 MiB for one file, 100 custom domains per project. ["Requests to static assets are free and unlimited."](https://developers.cloudflare.com/pages/functions/pricing/) | Fits. The terms do not allow using the free CDN to serve video or mostly large files. Users' videos never touch the host, and the site ships no video file. |
| [Netlify](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) | Not stated on the pages read. The [website terms](https://www.netlify.com/legal/terms-of-use/) refer to a separate Self-Serve Subscription Agreement, which I have not read. | 300 credits a month, hard limit. 20 credits per GB sent, so about 15 GB. | Works for a small launch. A busy week could use up the month. |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby) | Not allowed: "You shall only use the Services under a Hobby plan for your personal or non-commercial use." ([terms](https://vercel.com/legal/terms), section 4) | 100 GB transfer a month | Do not use for this product. |
| [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) | Not intended for or allowed as free hosting to run an online business, and sites that mainly offer commercial software as a service are not permitted. | 1 GB site, soft 100 GB a month | Do not use for this product. |

## Two limits to remember

- **A Windows installer will not fit on Cloudflare Pages.** An Electron installer is far larger than 25 MiB. It needs another place, such as GitHub Releases or object storage. That choice can wait until an installer has been tested.
- **The address is part of the storage.** Browsers tie projects to the exact site address. If the editor moves from a free `*.pages.dev` address to a custom domain later, people will not see the projects they made at the old address. Choose the final address before inviting users.

## What to upload

```
pnpm --filter @acp/contracts build
pnpm --filter @acp/web build
pnpm --filter @acp/site build
```

Upload `apps/site/dist`. No server code, no environment variables and no special isolation headers are needed. `_headers` in that folder sets caching and safety headers in Cloudflare's and Netlify's format.

Before publishing, follow [the launch checklist](LAUNCH_CHECKLIST.md) and use `build:live` for the last command. It refuses to build while an address, a legal approval or another detail is missing.
