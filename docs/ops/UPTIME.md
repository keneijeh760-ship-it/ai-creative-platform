# Uptime checks that cost nothing

Not set up yet. Read on 25 December 2026.

[UptimeRobot](https://uptimerobot.com/pricing/) has a free plan with 50 checks, one every 5 minutes, and says it is "good for personal and commercial projects". It sends an email when something is down.

| Check | Address | Kind |
|---|---|---|
| Website | `https://<site>/` | keyword `Creative Studio` |
| Browser editor | `https://<site>/app/` | answers 200 |
| AI server | `https://<ai server>/health` | keyword `"ok":true` |
| API, only if the large cloud system runs | `https://<api>/health` | keyword `"database":"ok"` |

One check every 5 minutes is 288 requests a day, far below the 100,000 free ones of the AI server.

A check cannot see that AI costs too much. Look at the owner summary of the AI server each day while there are few users.

For the providers themselves, subscribe by email to [Cloudflare's status page](https://www.cloudflarestatus.com/) and [GitHub's status page](https://www.githubstatus.com/).
