# Models and budget

Read on 2026-12-25. Prices change, so check them again before buying anything. No paid API call was made for the tables. On 26 December 2026 one real agent task (six clips, 24 calls to gpt-6-luna, a 23 second video) cost about $0.001. The scores below come from our own small test.

## Answer in short

- Use `openai/gpt-6-luna` for almost everything, with `anthropic/claude-haiku-5.5` as the fallback. Both cost $0.10 per million input tokens and $0.50 per million output tokens.
- Use `anthropic/claude-sonnet-5.6` only after the small model has given answers that the app rejected. It costs 20 times as much as the small models. `openai/gpt-6.1-terra` costs half as much and is still in the price table.
- Buy one-off credit with automatic top-up switched off. The app stops at $15 in total and $0.50 a day by default.
- $15 pays for about 7,500 assistant requests, or 1,350 ordinary agent tasks, or about 28 user-months of typical use. These are estimates. The arithmetic is below.
- Do not ship our key inside the desktop app. Anyone can take it out. The small server that holds the key runs at a test address and has no paying users yet: see [`docs/ops/AI_SERVER.md`](../ops/AI_SERVER.md).

## How the models did on our jobs

Measured on 26 December 2026 through OpenRouter. Six jobs with answers written beforehand, three tries each: choose the good takes, respect a spoken correction in Pidgin, stay under 30 seconds, ignore an instruction hidden in the footage, calculate timeline cuts, and write a title, hook and description. The last job checks lengths only, not taste.

| Model | Right | Usual wait | Cost of one job | What went wrong |
|---|---|---|---|---|
| gpt-6-luna | 18 of 18 | 2.8 s | $0.00011 | three times it copied the sentence after the line id; the choice was right |
| Claude Haiku 5.5 | 15 of 18 | 3.8 s | $0.00021 | two needless warnings, one description too long |
| Gemini 2.5 Flash-Lite | 14 of 18 | 2.8 s | $0.00020 | wrong timeline arithmetic all three times, one hook too long |
| gpt-6.1-terra | 18 of 18 | 2.5 s | $0.00068 | |
| Claude Sonnet 5.6 | 10 of 10 | 3.1 s | $0.00323 | the other 8 tries were refused because the account had no credit |
| Claude Opus 5.5 | not tested | | | refused, no credit |

Terra and Sonnet made no mistakes, so this test cannot say which is better. Sonnet stays the strong model because the owner asked for it. Terra costs about a fifth as much per job here, so change to it if the strong model's cost becomes a problem. Eighteen tries are too few to see small differences.

## Naira and dollars

| Rate | Value | Source |
|---|---|---|
| Official, 22 December 2026 | about N1,398 to N1,403 | [Nairametrics](https://nairametrics.com/2026/12/23/naira-depreciates-to-n1403-as-currency-loses-n21-in-december/) |
| Parallel market | about N1,530 | a search headline from abokiforex, not opened, so treat it as weak |
| Used here | N1,550 | our own cautious figure, because cards are often charged above the official rate |

N30,000 / 1,550 = $19.35. We take off 10% for tax and card fees, which is an assumption: $19.35 x 0.90 = $17.42. The app limit is $15, which leaves about $2.40 for price errors and tests outside the app.

## Prices

Dollars per million tokens. "Cached" is input the provider has seen a short time before.

| Model | Input | Cached | Output | Notes |
|---|---|---|---|---|
| OpenAI gpt-6-luna | 0.10 | 0.01 | 0.50 | sees images, structured output, tools; input doubles above 272K tokens |
| Anthropic Claude Haiku 5.5 | 0.10 | 0.01 | 0.50 | up to 100K tokens in a prompt, then 0.50 and 2.50 |
| Google Gemini 2.5 Flash-Lite | 0.10 | 0.01 | 0.40 | |
| Google Gemini 3.5 Flash-Lite | 0.30 | | 2.50 | |
| Google Gemini 3.8 Flash | 0.75 | | 3.75 | doubles after 31 December 2026 |
| DeepSeek V4.1 flash | 0.15 | 0.003 | 0.60 | off-peak; twice as much at peak |
| Groq gpt-oss-20b | 0.17 | | 0.36 | open weights, no images |
| Groq gpt-oss-120b | 0.33 | | 0.71 | open weights, no images |
| Vercel qwen3.7-flash | 0.03 | 0.006 | 0.13 | sees images; prices rise above 32K tokens |
| Vercel gpt-oss-20b | 0.03 | | 0.14 | open weights, no images; varies by host |
| OpenAI gpt-6.1-terra | 1.00 | 0.05 | 5.00 | our strong model until 26 December 2026 |
| Anthropic Claude Sonnet 5.6 | 2.00 | 0.10 | 10.00 | our strong model, chosen by the owner; it does not accept a demand for one tool |
| Anthropic Claude Opus 5.5 | 4.00 | 0.20 | 20.00 | the app's default before this work |

Sources, all read 2026-12-25: [OpenAI](https://developers.openai.com/api/docs/pricing), [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing), [Google](https://aistudio.google.com/docs/pricing), [DeepSeek](https://api-docs.deepseek.com/quick_start/pricing), [Groq](https://console.groq.com/docs/models), [Vercel AI Gateway model list](https://ai-gateway.vercel.sh/v1/models).

[Vercel AI Gateway](https://vercel.com/docs/ai-gateway/pricing) adds no markup and gives $5 of free credit a month on some models. We could not confirm that our models are among them. [OpenRouter](https://openrouter.ai/pricing) charges 5.5% when credit is bought.

### Free tiers

| Offer | Limit | Problem |
|---|---|---|
| Google free tier | not published on the page | Google may use the content to improve products and people may read it. The [terms](https://aistudio.google.com/docs/terms) say not to send personal or confidential information, and require a paid service for users in the EEA, UK and Switzerland. Not fit for users' footage. |
| OpenRouter free models | 50 requests a day, 20 a minute; 1,000 a day after buying $10 of credit | Data rules differ by host. Good for our own tests, not for users. |
| OpenAI and Anthropic | none for these models | Anthropic's smallest purchase is $5 |

### Paying from Nigeria

[OpenAI](https://developers.openai.com/api/docs/supported-countries) and [Anthropic](https://www.anthropic.com/supported-countries) list Nigeria as supported. Nigerian press reports say naira cards from several banks work abroad again within quarterly limits far above our budget. Nobody has tried a payment to Vercel, OpenAI or Anthropic with the owner's card. That is the first thing to find out.

## Which model for which job

"In the app" says whether the job exists in the product today.

| Job | Model | Fallback | In the app |
|---|---|---|---|
| Simple edits such as "remove silences" | none: rules in the app, free | | yes |
| Request into timeline actions | gpt-6-luna | Claude Haiku 5.5, then Claude Sonnet 5.6 after rejected answers | yes |
| Looking at frames | gpt-6-luna, at most 8 small frames | Claude Haiku 5.5 | yes, in the edit assistant only |
| Long agent tasks | gpt-6-luna | Claude Haiku 5.5; Claude Sonnet 5.6 for 2 turns after rejected steps | yes |
| Descriptions, titles, chapter text | gpt-6-luna | Claude Haiku 5.5 | yes, as text files written by an agent |
| Transcription | whisper.cpp on the user's computer, free per minute | gpt-4o-mini-transcribe at $0.003 a minute, or Groq whisper-large-v3-turbo at $0.04 an hour | no |

Why these two: equal price, both see images and call tools, and they come from different companies, so one outage does not stop both. Results published by others are mixed. On [Zapier's AutomationBench](https://zapier.com/benchmarks/claude-haiku5_5-report), GPT-6 Luna reached up to 20.7% and Claude Haiku 5.5 up to 12.0%, with many refusals by Haiku at launch. Low scores like these mean long agent tasks will fail often with any cheap model. That is why the app checks every step. Test qwen3.7-flash too: it costs about a third as much, but we found no result close enough to our job to choose it now.

### Local models

Transcription is the job to do locally. whisper.cpp lists about 273 MB of memory for the tiny model and 388 MB for base, which an ordinary laptop can hold. Its licence and speed must be checked before we add it. A local language model that plans edits and reads images would need several gigabytes of memory next to a video editor. We do not recommend that for ordinary laptops, and did not test it.

## Tokens per request

| | Before | Now | How we know |
|---|---|---|---|
| Edit assistant, 46 clips | 20,644 in, 501 out | 3,540 in, 451 out | simulated benchmark, average over 20 requests |
| Images per request | up to 24 | at most 8, 384 pixels wide | code |
| Agent, fixed part of each turn | | about 3,600 in | instructions 448 plus tools 3,109, estimated at 2.5 bytes a token |

Run the benchmark with `pnpm --filter @acp/evals bench:router`. It needs no network.

| 20 requests | Calls | Cost | Per request |
|---|---|---|---|
| Before, Claude Opus 5.5 | 20 | $1.8519 | $0.0926 |
| Old prompt with gpt-6-luna | 20 | $0.0463 | $0.0023 |
| Now | 18 | $0.0176 | $0.00088 |

**This is an estimate from simulated runs.** The prompts are real, but the answers are written by hand: 4 requests answered by rules, 1 from the cache, 1 passed to the strong model, which was gpt-6.1-terra then. We also assume 400 hidden reasoning tokens for each answer. The table says nothing about quality. Most of the saving comes from the cheaper model (40 times). The rest (2.6 times) comes from rules, the cache, fewer frames and a shorter timeline.

## Cost per user

Cautious figures. Cache discounts are not counted.

- Assistant request: $0.002, a little over twice the simulated $0.00088.
- Ordinary agent task, 10 turns of 7,600 tokens in and 700 out: 76,000 x $0.10/M + 7,000 x $0.50/M = $0.0076 + $0.0035 = **$0.0111**.
- Long agent task, 30 turns of 13,600 in and 1,000 out: 408,000 x $0.10/M + 30,000 x $0.50/M = $0.0408 + $0.0150 = **$0.0558**.
- 25% on top for retries, rejected answers and the strong model.

| User | Use in a month | Sum | With 25% | Naira |
|---|---|---|---|---|
| Light | 30 requests, 4 tasks | 0.060 + 0.044 = 0.104 | $0.13 | about N200 |
| Typical | 100 requests, 20 tasks | 0.200 + 0.222 = 0.422 | $0.53 | about N820 |
| Heavy | 400 requests, 60 tasks, 20 long tasks | 0.800 + 0.666 + 1.116 = 2.582 | $3.23 | about N5,000 |

The amounts of use are guesses, because the product has no users to measure yet.

## What N30,000 buys

| $15 spent only on | Amount |
|---|---|
| Assistant requests | 15 / 0.002 = 7,500 |
| Ordinary agent tasks | 15 / 0.0111 = about 1,350 |
| Long agent tasks | 15 / 0.0558 = about 268 |
| Tasks that all reach the $0.10 limit | 15 / 0.10 = 150 |
| Assistant requests the old way | 15 / 0.0926 = about 160 |

- **N30,000 once:** enough for development, testing and a small trial. For example, 5 typical users for 3 months is 15 x $0.53 = $7.95, which leaves $7 for our own tests.
- **N30,000 every month:** about 28 typical users, 115 light users or 4 heavy users, with nothing left for tests.

The monthly case needs one change. The total limit counts everything ever spent and does not start again each month, so the user would have to raise it.

## What a paid plan must charge

AI is one cost. Payment fees, tax, support and hosting come on top and are not included here.

- A plan must have a limit on AI use. Without one, a single heavy user costs about N5,000 a month.
- With $1 of AI a month in each plan, the worst case is N1,550. That covers about twice the typical use.
- To keep AI at or below 30% of the price: 1,550 / 0.30 = about **N5,200 a month**.
- At N2,500 a month, the worst case takes 62% of the price and a typical user takes 33%. Any price below N1,550 can lose money on AI alone.

The editor itself costs us nothing per user because it runs on their computer, so a free plan without AI is affordable.

## Users bringing their own key

Sensible as an option for skilled users: we pay nothing for their AI, and they set their own limit with the provider. It is a poor main plan, because most creators have no API account and buying one needs a foreign card payment. Today the app reads a key from `OPENROUTER_API_KEY` at start. Before release it needs a settings screen that stores the key with the operating system's encryption. That screen is not built.

## Before going live

1. Buy one-off credit and leave automatic top-up off.
2. Set a credit limit on the key itself in OpenRouter as well. The app's limit protects one computer, not a key used on several.
3. Run 20 to 30 real requests on both small models. At $0.002 each, 60 requests cost about $0.12.
4. Keep `ACP_LOCAL_DIRECTOR_MODEL` on the small model. Claude Opus 5.5, which `.env.example` named before, costs about $0.09 a request.
