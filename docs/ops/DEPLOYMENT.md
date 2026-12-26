# Deployment

Written on 25 December 2026. **Nothing here has been deployed.** Prices were read that day from the linked pages. Check them again before paying.

## What runs where

```
 Visitor ──> Cloudflare Pages      website, and the browser editor at /app/       free
 Windows ──> GitHub Releases       the installer to download                      free
 Windows app ──> Cloudflare Worker  AI server: holds the AI key, licences, limits  free, AI use is paid
                      └──> AI provider

 NOT NEEDED FOR THE FIRST RELEASE
 one server ──> API, Temporal, two workers, Postgres                              from about €30 a month
```

Projects and videos stay on the user's own computer or in their browser. The website, the editors and export work without the AI server.

**The large cloud system (`apps/api`, Temporal, `services/ai-worker`) is not needed for the first release. Leave it off.** It is for accounts, shared projects and cloud generation, which the first release does not have.

## What each part costs

| Part | Each month | Limits that matter |
|---|---|---|
| Website and browser editor, [Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/) | 0 | 20,000 files, 25 MiB for one file. More in [HOSTING.md](../web/HOSTING.md) |
| Installer, [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) | 0 | under 2 GiB for each file, no limit on downloads |
| AI server, [Cloudflare Workers](https://developers.cloudflare.com/workers/platform/pricing/) free plan | 0 | 100,000 requests a day, 10 ms of processor time for each. At a limit it stops and does not bill. The paid plan is $5 a month: not needed now |
| AI use | what you load | Buy a small one-off credit, leave auto-reload off, and put a budget on the key |
| CI and builds, [GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) | 0 | Free while the repository is public. **If it becomes private, minutes are counted** |
| Docker images, [GitHub registry](https://docs.github.com/en/billing/concepts/product-billing/github-packages) | 0 | Published only by hand, not needed now |
| Uptime checks | 0 | see [UPTIME.md](UPTIME.md) |
| A name of your own, such as a `.com` | about $1 (about $10 to $11 once a year) | Optional: the free `*.pages.dev` address works. This is not an official figure; the registrar shows the exact price before you pay |
| **First release** | **0, plus AI credit and an optional name** | |

A free address has one catch. Browsers tie projects to the address, so people lose sight of their projects if the editor moves to another one later. Choose the final address before inviting people.

### If the large cloud system is switched on later

| Part | Each month |
|---|---|
| One server with 8 GB of memory, [Hetzner CPX32](https://www.hetzner.com/cloud/regular-performance/) | €30.49 before tax |
| File storage, [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) | 0 up to 10 GB, then $0.0185 for each GB |
| Temporal | 0, it runs on the same server |
| Email | depends on the service |
| **Total** | **from about €30, twice the whole budget, every month** |

The memory limits in the compose file add up to about 3.7 GB, so the 4 GB server (CPX22, €16.99) would be very tight. These sizes are estimates. Nothing has been measured under load.

It is not ready to be switched on either. Close these gaps in the code first:

1. **Email needs a login.** `mail.service.ts` sends without a user name, password or forced encryption. Hosted mail services refuse that, and nobody can confirm an address.
2. **All visitors look like one.** Behind the front server the API sees one address for everybody, so its limit of 20 sign-in requests a minute is shared by all users. It must be told to trust the front server.
3. **New accounts have no credits** in production, and there is no way to buy any.

Temporal's own hosted service cannot be used today: the workers have no setting for its login.

## Accounts and secrets

Accounts to open: **Cloudflare** (free). GitHub exists already. The AI provider, Paystack and mail accounts are described in `docs/ops/AI_SERVER.md`.

Put these in GitHub under Settings, Secrets and variables, Actions. Until they exist, the deploys do nothing and stay green.

| Name | Kind | For | Needed |
|---|---|---|---|
| `CLOUDFLARE_API_TOKEN` | secret | website and AI server | yes |
| `CLOUDFLARE_ACCOUNT_ID` | secret | the same | yes |
| `CLOUDFLARE_PAGES_PROJECT` | variable | name of the Pages project, if it is not `creative-studio` | no |
| `AI_SERVER_URL` | variable | built into the Windows app, and used to check the server after a deploy | when the AI server runs |
| `WINDOWS_CSC_LINK`, `WINDOWS_CSC_KEY_PASSWORD` | secret | signing the installer. Without them Windows warns people | no |

The AI server's own secrets (`OPENROUTER_API_KEY`, `LICENCE_SECRET`, `OWNER_TOKEN` and others) go to Cloudflare, never to GitHub. The large cloud system reads its secrets from `infra/production/.env` on the server; the names are in `infra/production/.env.example`.

## Steps, in order

### Once, after this branch is merged

1. Wait until CI is green on `main`.
2. In GitHub, Settings, Rules: protect `main` and require the check `ci-ok`. In Settings, Advanced Security: turn on Dependabot alerts, Dependabot security updates and push protection. All free for a public repository.
3. In Settings, Environments: open `website-public` and `ai-server` and add yourself as a required reviewer, if you want to press a button before each public deploy. They appear after the first run, or you can make them now.

### The website

4. Open a Cloudflare account. Do not pick a paid plan.
5. Make the project. On your computer: `npx wrangler@4 login`, then `npx wrangler@4 pages project create creative-studio --production-branch main`. If the name is taken, choose another and set `CLOUDFLARE_PAGES_PROJECT`.
6. In Cloudflare, My Profile, API Tokens, make a custom token for your account only: *Cloudflare Pages: Edit*. For the AI server add *Workers Scripts: Edit* and *D1: Edit*. Store it as `CLOUDFLARE_API_TOKEN`. The account id is on the Workers and Pages page.
7. In GitHub, Actions, run **Deploy website** with `preview`. Open the address it prints and make a short video in the editor.
8. Fill in `apps/site/src/config.ts`: the final address, a contact address, and the privacy page once you have read it. The public deploy refuses to run before that, and `main` goes to the preview address until then.
9. Merge that change. After CI, the website goes public by itself. For a name of your own, add it in Cloudflare under the Pages project, Custom domains.

### The AI server

10. Follow `docs/ops/AI_SERVER.md`. The first deploy is by hand, because the secrets must be stored in Cloudflare.
11. When `database_id` in `wrangler.jsonc` is real, later changes on `main` deploy by themselves. Set `AI_SERVER_URL`, so that a broken deploy shows up as a failure.

### The Windows app

12. In Actions, run **Windows installer**. Download the result, install it on a clean Windows computer and export a video.
13. Set the version in `apps/desktop/package.json`, merge, then make the tag: `git tag v0.1.0`, `git push origin v0.1.0`. A draft release appears under Releases.
14. Test the file from the draft, write what changed, and publish it. The draft also has FFmpeg and its source. Leave them in: the licence of FFmpeg asks for it. Read the questions for a lawyer in `RELEASE_WINDOWS.md` before selling anything.
15. Put its address, size and checksum in `site.windows` in `apps/site/src/config.ts`. The download button then appears.

### Afterwards

16. Set up the free checks in [UPTIME.md](UPTIME.md) and read [ROLLBACK.md](ROLLBACK.md) once.

## The workflows

| File in `.github/workflows` | Runs | Does |
|---|---|---|
| `ci.yml` | pull requests, `main` | tests, browser tests, builds and starts the Docker images. Pull requests run only the parts they touch |
| `security.yml` | pull requests, `main`, Mondays | known holes in packages, secrets in the history |
| `deploy-site.yml` | by hand, or `main` after CI | website and browser editor |
| `deploy-ai-server.yml` | by hand, or `main` after CI | database changes, then the AI server |
| `release-windows.yml` | by hand, or a tag `v...` | installer; a tag also makes a draft release |
| `publish-images.yml` | by hand | Docker images, for the large cloud system only |

`osv-scanner.toml` lists holes that were known on 25 December 2026, with the reason each can wait. The list ends on 31 March 2027. The check then fails until someone looks again.

## Switching on the large cloud system, later

On a server with Docker, with a name such as `api.example.com` pointing to it and only ports 80 and 443 open:

1. `git clone` the repository and copy `infra/production/.env.example` to `infra/production/.env`. Fill it in. `API_ADDRESS` is the bare name, `API_PUBLIC_URL` is the same with `https://`.
2. Make the storage bucket yourself. The system does not create it in production.
3. `docker compose -f infra/production/compose.yml up -d --build`. The order is fixed: database, migrations, first data, then the API and the workers. A failed migration stops the start.
4. `docker compose -f infra/production/compose.yml ps` must show every running part as healthy.
5. Set up the nightly backup in [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md).

`infra/production/smoke-test.sh` does all this with throwaway passwords. CI runs it whenever these files change.
