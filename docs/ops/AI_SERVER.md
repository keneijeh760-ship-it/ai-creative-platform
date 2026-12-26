# The AI server

`apps/ai-server` holds the AI provider key, knows who has paid, and keeps the spending limits. The key is never in the app or the browser.

**State on 25 December 2026: written and tested on this computer only.** It is not deployed. No real AI model, no real Paystack account and no real mail service has been used with it. The tests use made-up ones. The server also ran in Cloudflare's own runtime on this computer (`npx tsx scripts/check-worker.ts` in `apps/ai-server`): racing calls, a wrong signature, repeated payment reports, the key page and the owner summary passed there. Paystack works in test mode only.

## How a request travels

1. The desktop app sends the request with the user's licence key to our server. It never sees the provider key.
2. The server checks the licence, the off switch, the model, the size and every spending limit.
3. In one database step it reserves the highest price the call could have. If any limit would be passed, nothing is sent and the user is told which one.
4. It asks OpenRouter, then replaces the reservation with the real cost.
5. If the user's connection drops, the app asks again with the same request number and gets the same answer. The provider is asked once and the cost is counted once.

The app keeps its own limits as a second guard. Projects, editing and export never ask the server, so an ended licence or a missing connection cannot lock them.

| Address | For |
|---|---|
| `GET /health` | Is it running, and is AI on |
| `GET /v1/status`, `POST /v1/generate`, `POST /v1/manage` | The app, with a licence key |
| `GET /buy`, `POST /buy`, `GET /paid` | Buying, in the browser |
| `POST /webhooks/paystack` | Paystack only, with a valid signature |
| `/owner/...` | You only, with the owner token |

## Why Cloudflare Workers with D1

It is free to start, keeps its data, and the data survives a restart. Limits read on 25 December 2026:

| Free limit | Amount | What it means here |
|---|---|---|
| [Requests](https://developers.cloudflare.com/workers/platform/limits/) | 100,000 a day | far more than the AI budget allows |
| [Processor time](https://developers.cloudflare.com/workers/platform/limits/) | 10 ms for each request; waiting for the AI does not count | the tightest limit, see below |
| [D1 rows written](https://developers.cloudflare.com/d1/platform/pricing/) | 100,000 a day | one AI call writes about 20, so about 5,000 calls a day |
| [D1 rows read](https://developers.cloudflare.com/d1/platform/pricing/) | 5 million a day | limits are running totals, so a call reads few rows |
| [D1 size](https://developers.cloudflare.com/d1/platform/limits/) | 500 MB for one database | calls are deleted after 60 days |
| [D1 backups](https://developers.cloudflare.com/d1/platform/limits/) | go back up to 7 days | |

When a daily limit is reached, AI and buying stop until midnight UTC. Nothing is charged.

The 10 ms of processor time has not been measured on Cloudflare. Requests with eight pictures are the ones to watch. If they fail there with error 1102, the choices are fewer pictures or the paid Workers plan.

## Limits

All of these are settings in `apps/ai-server/wrangler.jsonc`.

| Setting | Now | Meaning |
|---|---|---|
| `USER_MONTH_USD` | 1 | AI for one user in each paid month |
| `USER_DAY_USD` | 0.25 | AI for one user in a day |
| `USER_CALLS_PER_MINUTE` | 20 | |
| `SERVICE_DAY_USD` | 1 | all users together |
| `SERVICE_MONTH_USD` | 10 | all users together |
| `MODELS` | not set | the three models in `packages/agent-runtime/src/prices.ts`; others are refused |
| `PRICE_MINOR` | empty | the price in kobo. Empty means nothing is on sale |

With 10 dollars for the whole service, ten users who each use everything reach the limit. Raise it when more people pay. One request is also limited to 1.5 MB, 8 pictures, 4,000 tokens of answer and 90 seconds.

The price is **not decided**. The plan suggested about N5,200 a month, which is `520000`.

## What you must supply

Secrets, by name. Put them in with the command below, never in a file or a chat.

| Name | What it is | Needed |
|---|---|---|
| `OPENROUTER_API_KEY` | key from OpenRouter. With `AI_GATEWAY_API_KEY` instead, the server uses Vercel AI Gateway | for AI |
| `LICENCE_SECRET` | 32 or more random characters. All licence keys are worked out from it. **Keep a copy in a safe place.** If it changes, keys already sent still work, but they cannot be shown or sent again | always |
| `OWNER_TOKEN` | 32 or more random characters, your password for the owner pages | always |
| `PAYSTACK_SECRET_KEY` | the **test** secret key, which starts with `sk_test_`. A live key is refused | to sell |
| `PAYSTACK_WEBHOOK_SECRET` | the webhook signing secret, which starts with `whsec_` | advised, see Paystack |
| `RESEND_API_KEY` | key from Resend, for sending licence keys by mail | optional |

Accounts: Cloudflare (free), OpenRouter, Paystack in test mode, and Resend with a domain of your own if you want mail. Resend's free plan allows [100 mails a day and 3,000 a month](https://resend.com/pricing). Without it the key is shown once on the page after payment, and you can look it up again.

## Setting it up

Run these in `apps/ai-server`. Nothing here costs money.

1. Sign in: `pnpm dlx wrangler@4.177.0 login`
2. Make the database: `pnpm dlx wrangler@4.177.0 d1 create creative-studio-ai`. Copy the `database_id` it prints into `wrangler.jsonc`.
3. Make the tables: `pnpm dlx wrangler@4.177.0 d1 migrations apply creative-studio-ai --remote`
4. Make two random secrets. Run this twice: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
5. Publish once, with AI still off: `pnpm dlx wrangler@4.177.0 deploy`. It prints the address of the server.
6. Store each secret: `pnpm dlx wrangler@4.177.0 secret put LICENCE_SECRET`, then the same for `OWNER_TOKEN` and the others. The command asks for the value. Until the first two exist, every page answers with an error. That is intended.
7. Put the address in `PUBLIC_URL` in `wrangler.jsonc`.
8. Open `<address>/health`. It must say `"ok":true`.

### AI

1. At [OpenRouter](https://openrouter.ai/settings/credits), buy a small one-off credit and leave auto top-up off. It charges a fee on each purchase, and the models cost the maker's list price.
2. Make a key for the server only, and set a credit limit on the key itself. This is the last line of defence if our own limits had a fault.
3. In OpenRouter's privacy settings, keep prompt logging off. The server also asks for this in every call, and sends each call only to the company that made the model.
4. Store the key as `OPENROUTER_API_KEY`, set `AI_ENABLED` to `"true"` and publish again.
5. Give yourself a licence (below) and try a few requests in the app. This will be the first test with a real model.

### Paystack, test mode

1. In the Paystack dashboard, switch to test mode.
2. Make a monthly plan with the price. Put its code (`PLN_...`) in `PAYSTACK_PLAN_CODE` and the same price in kobo in `PRICE_MINOR`. Paystack charges the amount of the plan, so the two must match.
3. Set the test webhook address to `<address>/webhooks/paystack`.
4. Store the test secret key. If your dashboard offers a webhook signing secret, store that too: Paystack calls the older signature [deprecated](https://support.paystack.com/en/articles/11633026), and the newer one also refuses old copies.
5. Publish, open `<address>/buy` and pay with a Paystack test card.
6. In the dashboard, try a refund and a cancellation, and look at the summary after each.

Tried on 26 December 2026 with Paystack in test mode, through the running server: a payment made a licence within seconds, a subscription was linked to it, a cancellation stopped the renewal and left the paid time, and Paystack refused a declined card. The card was charged through Paystack's API, not by hand on its page. A monthly renewal has not been seen yet, because the first one falls a month later. A finished refund took the paid month back at once.

Extra credits are on sale when `CREDITS_PRICE_MINOR` is set. The test server sells them for N3,000 (`300000`). They give as much AI as `CREDITS_USD`, which is 1 dollar. At N1,403 for a dollar, with the fees of OpenRouter, the bank and Paystack, about N1,300 of that is left, before tax and hosting. Check that sum when the rate moves.

Subscriptions are offered by card only. Real payments need a decision by you and a change in `src/config.ts`, `src/payments.ts` and the text of the buy page, which all refuse or mark anything that is not a test.

### The desktop app

Build it with `ACP_AI_SERVER_URL` set to the address. It is not a secret. The start page then has "AI and licence".

## Running it day to day

In PowerShell, with your own address and token:

```powershell
$server = 'https://...'; $me = @{ authorization = "Bearer $(Read-Host 'Owner token')" }
Invoke-RestMethod "$server/owner/summary" -Headers $me | ConvertTo-Json -Depth 5
```

| To do | Send with `-Method Post -Body '...'` |
|---|---|
| Stop AI for everyone at once | `/owner/ai` with `{"on":false}` |
| Start it again | `/owner/ai` with `{"on":true}` |
| Give someone a licence without payment | `/owner/licences` with `{"email":"...","days":30}` |
| Switch a licence off or on | `/owner/licences/<id>` with `{"action":"switch-off"}` or `"switch-on"` |
| Replace a key that got out | the same address with `{"action":"replace-key"}` |
| Look up or send a key again | `{"action":"show-key"}` or `{"action":"send-key"}` |

Look at the summary each day while there are few users. `paymentsToLookAt` lists payments the server did not understand, such as a partial refund or a wrong amount. `keysNotSent` lists mails that did not go out.

## What payments do

| Event | Effect |
|---|---|
| Paid | a licence is made, its key is shown and sent |
| Renewed | one more month, and a new month of AI |
| Failed | nothing at first. Paystack tries again, and AI goes on for 3 days after the paid time |
| Cancelled | AI goes on until the paid time ends |
| Refunded in full | that month is taken back at once |
| Refunded in part, or disputed | nothing by itself; it is listed for you |

A refund does not stop the subscription. Cancel it in Paystack too. Each payment counts once, however often and in whatever order Paystack reports it.

## What is stored

- Email address, a hash of the licence key, dates, and payment numbers. No card details: Paystack keeps those.
- For each AI call: time, model, number of tokens and cost. **Not the request.** It is removed after 60 days.
- The answer of a call, encrypted with the user's own licence key, so that it can be sent again after a lost connection. It is removed 10 to 25 minutes later.
- Request logs are off, and the code logs only kinds of errors.

The privacy page must say this, and must name OpenRouter, the model companies, Cloudflare, Paystack and Resend, before anyone buys.

## Short threat review

| Threat | Defence | Tested |
|---|---|---|
| Someone takes the provider key out of the app | it is not there | yes |
| Two requests race for the last money | check and reservation are one database transaction | yes, for all four money limits |
| One user, or all together, spend too much | limits per user and for the service; the highest price is reserved first; the credit limit on the OpenRouter key | ours yes, OpenRouter's no |
| A crash hides spending | a reservation without a result stays counted | yes |
| A request that costs more than it seems | the server reads picture sizes itself, caps the answer, and drops links and files hidden in earlier answers | yes |
| A made-up or repeated payment report | signature on the raw body; one row for each payment; 5 minute limit with the newer signature | yes |
| The database leaks | only hashes of keys; answers are sealed. Email addresses would be exposed | yes, except the emails |
| `LICENCE_SECRET` leaks | with the licence ids from the database, all keys could be worked out. Change it and replace the keys | no |
| Someone sees another person's key on the page after payment | the page needs a cookie from the browser that started the payment | yes |
| Guessing licence keys | 160 random bits | not needed |
| A licence key is shared | the limits are shared too, so it costs us no more. You can replace the key | limits yes |
| Another website uses a visitor's browser | only `SITE_ORIGIN` may call the API from a browser | yes |
| Private text in logs | logs are off and hold only error names | yes |

What remains:

- Anyone can send many empty requests and use up the free daily requests. AI and buying would then stop until midnight, but nothing would be charged. Cloudflare's own rate limiting rules can help once there is a domain.
- A program running as the same Windows user can read the licence key, as it can read anything of that user.
- After a user's connection drops, Cloudflare lets the call go on for [at most 30 seconds](https://developers.cloudflare.com/workers/runtime-apis/context/). An answer that takes longer is lost, and its highest price stays counted.
- When the provider fails with a server error, the highest price is counted against the user, because the provider may still charge.
- Prices are a list in our code. If a provider raises them, the count is too low until the list is changed. The prepaid credit is then the limit.
- The browser editor has no AI yet. It says that its rules are not AI, and that is still true.

## Trying it without any account

`pnpm --filter @acp/ai-server dev` runs the whole server on `http://127.0.0.1:8788` with a made-up provider and a made-up Paystack. Its answers say that they are not AI. Open `/buy`, get a test key, and start the desktop app with `ACP_AI_SERVER_URL=http://127.0.0.1:8788`.

To change the AI provider, write another `ModelClient` and add it in `apps/ai-server/src/provider.ts`.
