# AI News Tracker

AI News Tracker collects dated updates from public sources. The local interface and `/feed.xml` share `public/data/feed.json`. The default sync uses extractive English text and does not require an API key or call Gemini.

Use Node.js 22.22 or newer. Run `npm ci`, then `npm run sync` to create the ignored local feed, and `npm run dev`. The initial sync requires network access and at least one successful source. Until a feed exists, the local UI and RSS report it unavailable. `npm test` uses fixtures and isolated temporary directories; `npm run lint` and `npm run build` are additional checks.

## Cloudflare free deployment preparation

The public deployment uses a Cloudflare Worker with static assets and a KV namespace, plus GitHub Actions for source checks. Configure accounts and free-tier quotas separately; usage, platform limits, and Actions schedule delays depend on the providers and are not guaranteed. No deployment runs automatically from this repository. The workflow uses the extractive summarizer; it does not use Gemini, Ollama, Telegram, personal browser state, or the local feed.

1. Create a private Cloudflare KV namespace for this deployment and a narrowly scoped API token with Workers KV Storage edit access for the account. Add GitHub Actions secrets `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_KV_NAMESPACE_ID`, and `CLOUDFLARE_API_TOKEN`. Never put those values in tracked files or logs.
2. In the `ai-news-tracker` repository, run the **Cloud snapshot sync** workflow manually with `seed` checked. It creates the first snapshot only if the key is absent. A normal run refuses a missing snapshot, and a seed run refuses to replace an existing one. Check the workflow result before enabling the schedule. A first seed starts new source baselines and history; it does not import personal state or the local snapshot.
3. Set the repository variable `RADAR_SYNC_ENABLED` to `true` to enable the scheduled workflow. Runs are scheduled at minutes 2, 7, 12, and so on; GitHub may delay or skip scheduled runs. One concurrency group prevents overlapping writers in this repository. Do not run a second writer against this key. Failed checks preserve each source's previous data; a run where all due checks fail leaves KV unchanged.
4. Run `npm run build:static`. It creates a fresh directory under ignored `.deploy-build` and prints the output directory; the existing `.next` and live feed are untouched. Copy `wrangler.toml` to ignored `wrangler.local.toml`, replace the asset directory with the printed path and replace the namespace placeholder with the KV namespace ID. Review the local configuration, then deploy explicitly using Wrangler with `--config wrangler.local.toml` after installing or invoking Wrangler. Rebuilds print a new directory, so update the local config before redeployment.

The Worker returns `/data/feed.json` and personalized `/feed.xml?tool=...&event=...` from the same snapshot, and serves the other files from static assets. It exposes only the fields needed by the interface; sync baselines and deduplication state stay in KV. Successful responses are cached for 60 seconds at the edge; updates can also take time to propagate through KV. A missing snapshot returns 503. GitHub Actions and Cloudflare KV free quotas are finite, and cache misses, RSS query variants, requests from different locations, and build frequency all affect usage. The build staging directories are ignored and can be reviewed and removed manually when no build uses them.

## Preview and sync

Preview candidates from the live official sources without writing the feed or calling an API:

```powershell
npm run sync -- --dry-run --force --show-candidates --output-dir "$env:TEMP\ai-radar-preview"
```

Run `npm run sync` from the project directory to update the live snapshot. `npm run sync -- --watch` checks for due sources every five minutes and can be stopped with Ctrl+C. Each source is only fetched when its own 5-minute, 6-hour, 12-hour, or 24-hour interval is due. `--watch` cannot be combined with `--force`. An existing Windows Task Scheduler or cron job may invoke the one-shot command; this project never installs a system task.

To regenerate in isolation, choose a **new empty** directory and run `npm run sync -- --output-dir "$env:TEMP\ai-radar-refresh"`. This writes only to that directory. Review its `feed.json` and source statuses before any manual replacement. A fresh directory has no old history or seen IDs and establishes new pricing baselines, so replacing an existing snapshot would discard that history; retain a backup. Routine syncs instead preserve the existing snapshot, history, seen IDs, and pricing baselines while migrating legacy signal labels.

## Optional Gemini

Gemini is not used by default. To opt in later, copy `.env.example` to `.env.local`, set `GEMINI_API_KEY`, and optionally set `GEMINI_MODEL`. **Gemini calls can incur charges.** After explicitly approving the cost, use `npm run sync -- --gemini --allow-paid-gemini`. A `--dry-run` with these flags also makes real, potentially billable calls. Keys stay server-side and `.env.local` is ignored by Git. A real Gemini account has not been tested end to end.

## Sources and limitations

The feed follows Antigravity, Cursor, Claude Code, Gemini, ChatGPT, v0, Windsurf, Ollama, Gemini CLI, Codex CLI, Copilot CLI, OpenCode, Cline, Qwen Code, and OpenHands. Release entries are read from official RSS/Atom feeds, dated release pages, or official documentation. Codex uses its official latest stable release page because the short Atom feed may contain only alpha builds. Windsurf uses the official **Devin Desktop** successor changelog, not unrelated Devin products. Prerelease tags and off-domain redirects are excluded.

The signal categories use rules, not semantic verification. Some single-sentence source notes appear as the headline alone to avoid repetition. The GitHub Copilot pricing source records only the Pro and Pro+ USD per-user monthly prices when both unambiguous cards are present. Its first successful observation is silent; subsequent matching price changes show the previous and current amounts. Unsupported currencies, annual billing, other plans, usage limits and unrecognized layouts are not covered. A failed parse retains the last successful observation. Existing pricing and quota checks only establish a baseline; later checks compare numbers in scoped plan text, so wording-only changes are ignored but non-numeric policy changes can be missed. The date on a detected plan change is the observation date, not necessarily its effective date. Check the original source before acting.

A failed source check or processing step retains the last good records and pricing baseline. One writer lock and a temporary file renamed in the same directory protect the snapshot from partial writes. If a process is forcibly stopped, `.sync.lock` may remain; remove it only after verifying no sync is running. Corrupt or unreadable snapshots are not overwritten. On first contact, the newest three candidates per source are processed and older history is marked seen; subsequent overflow remains for later runs.

## Public reset announcements

The feed can include short excerpts from independent trackers for public Codex and Antigravity quota reset announcements. Each item links to its original X post and identifies the tracker; it includes the post's UTC timestamp, not a claim that every account has updated. Antigravity posts saying a reset is underway are labeled **announced**, not completed. Promises, deadlines, questions, negations, conditional statements, personal resets and unsupported authors are excluded.

Codex Reset Tracker's Atom feed is cross-checked against NextReset's public primary-confirmation dataset; an entry needs the same Tibo (@thsottiaux) permalink and UTC post time in both. GeminiReset.net's public reset ledger is filtered for explicit @_mohansolo announcements. The latter dataset is attributed to [GeminiReset.net](https://www.geminireset.net/antigravity-reset/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). X's unauthenticated page currently does not expose post contents to this reader, so these are attributed tracker reports, not independent direct verification. Each tracker is checked every five minutes when sync is running; no X credentials or paid requests are used.

## Browser reset alerts

Open RSS & Alerts, choose Codex CLI and/or Antigravity and allow notifications. Preferences are local to this browser and independent of feed filters. With the watcher running, keep one tab open. It checks the local snapshot once a minute. The public trackers can lag, and suspended tabs, closed browsers and OS notification settings can delay or suppress delivery. Only new tracker announcements posted after enabling the tool and less than 24 hours old are eligible. No push subscription or external notification service is used.

## Reset monitor and Windows notifications

The **Resets** tab shows each tracker's latest report, last successful check, health and (for Codex) whether independent reports agree, are pending, or differ. Its UTC calendar and history use a separate local history of up to 500 reports, independent of the 250-item main feed. Tracker status can be stale or delayed; an announcement or confirmation does not establish the state of a particular account.

Browser alerts and Windows alerts are separate opt-ins. Browser alerts require an open tab. To opt into Windows alerts for the current session, run `npm run sync -- --watch --windows-alerts` in a terminal and keep it running. The watcher checks source status every five minutes and stops with Ctrl+C. It does not install a task or run after the terminal exits. It ignores reports posted before that watcher started, saves delivered IDs locally under `.local/`, and retries delivery failures while running. Starting both browser and Windows alerts can produce duplicate notifications.

Check Windows delivery explicitly with `npm run alerts:test`; this sends a labeled test only. The notifier uses a Windows PowerShell toast when its registered sender is available, or a temporary system-tray balloon if Windows reports that toast identity is missing. The watcher reports which method was selected. Global Windows notification settings can suppress either method, and the fallback cannot verify a missing sender's individual settings. No registry or startup setting is changed; no remote data controls the command or notification text. Abrupt termination can leave `.local/windows-alerts.lock`; a verified dead PID is recovered automatically, while an unreadable or live lock requires inspection. As with any local notification, OS suppression or a crash between display and saving state can prevent delivery or cause a repeat.

## Reading controls

The Latest feed groups items only when they share a specific versioned release source, tool and date. Each matching update keeps its own signal, source notes, link and read control; ordinary same-day articles and reset reports are not merged. Groups can be expanded or collapsed. Search matches all entered words across tool, company, version, signal, text and reset author.

Use **Unread only** to filter, **Compact** to reduce detail, and **Mark filtered read** to mark all updates matching the current filters, including rows in collapsed groups. Individual rows can be marked read or unread. **Reset read history** marks all updates unread. These preferences and read IDs stay in this browser's local storage; clearing site data clears them. Reset history and notifications are independent.

## Telegram reset alerts

Telegram alerts are an independent opt-in for the validated Codex and Antigravity public tracker reports. Create a bot with Telegram's BotFather, start a conversation with your bot, and obtain the numeric ID of the intended chat. Put `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in `.env.local` (see `.env.example`), or supply them as environment variables. Keep the token private. Run `npm run sync -- --watch --telegram-alerts`; keep the watcher running. This can be combined with `--windows-alerts` on Windows. Each channel has independent delivery state and can notify for the same report. Telegram requires outbound HTTPS, not a public inbound port or Gemini API.

One way to find a private chat ID on Linux, after sending your bot a message, is the following. The token is read without echo and passed to curl via standard input rather than a command-line argument. Only chat IDs are printed. This method requires the bot not to have a webhook configured; do not share the output with others.

```bash
read -rs -p 'Bot token: ' RADAR_TOKEN; echo
printf 'url = "https://api.telegram.org/bot%s/getUpdates"\n' "$RADAR_TOKEN" | curl --silent --show-error --fail --config - | node -e 'let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>{let j=JSON.parse(s);if(!j.ok)process.exit(1);for(const u of j.result||[]){const c=u.message?.chat;if(c)console.log(c.type, c.id)}})'
unset RADAR_TOKEN
```

The first activation records a silent baseline. Only eligible reports posted after activation and less than 24 hours old are sent; a restarted watcher retains its original activation time and retries eligible failed deliveries. A new token or chat starts a fresh silent baseline. Successful delivery IDs and rate-limit retry times are stored in `.local/telegram-alerts.json`, or in the directory named by `AI_RADAR_STATE_DIR`; keep this directory persistent and private. HTTP 429 `retry_after` is respected. Invalid or unreadable state stops startup instead of replaying history. Telegram delivery is at-least-once: a timeout or crash after Telegram accepts a message but before state is saved can produce a duplicate. Telegram, network outages, tracker delays, and reports older than 24 hours can prevent or delay notifications.

### Optional Linux VPS service

The supplied `deploy/ai-radar-telegram.service` is a template for a dedicated Linux host with systemd, Node.js 22.22 or newer, npm, and outbound HTTPS. It does not expose a port. Install the project at `/opt/ai-radar` first (including `package-lock.json` and `deploy/`); do not copy `.env.local`, `.local`, `node_modules`, or private feeds from another machine. The following commands are for the VPS and require sudo:

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin ai-radar
cd /opt/ai-radar
sudo npm ci
sudo install -m 0644 deploy/ai-radar-telegram.service /etc/systemd/system/ai-radar-telegram.service
sudo install -m 0600 /dev/null /etc/ai-radar.env
sudoedit /etc/ai-radar.env
```

In `/etc/ai-radar.env`, add the two lines `TELEGRAM_BOT_TOKEN=...` and `TELEGRAM_CHAT_ID=...` with your own values. The service manager reads this root-owned file. Do not put secrets in the unit, shell history, or logs. Then explicitly start it when ready:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now ai-radar-telegram.service
sudo systemctl status ai-radar-telegram.service
sudo journalctl -u ai-radar-telegram.service -f
```

The service owns `/var/lib/ai-radar` for its isolated feed, alert state, and locks. Do not run a second writer against that feed directory. On restart, systemd stops the service control group and its pre-start step removes only that exclusive feed's stale `.sync.lock`; Telegram's own lock checks the prior process before recovery. Back up the alert state if moving hosts; removing it creates a new silent baseline. After changing code run `npm ci` if dependencies changed, then restart the service. Stop or disable it with `sudo systemctl disable --now ai-radar-telegram.service`. A VPS can incur hosting charges; no paid API is needed.

## Feed quality and view options

The feed and RSS apply deterministic English cleanup to both existing and new entries. Original notes and links remain available under Source notes, and stored IDs are unchanged. Critical labels use conservative rules; review the source for the full context. Very narrowly identified infrastructure entries are hidden by default and can be shown in View options. Same-day, same-company entries with the same long title and different source URLs may be grouped as the same update; each item and source remains accessible.

Use View options for Since last visit, Bookmarks only, Show infrastructure, Sort by importance, and Focus mode. Focus mode shows Critical, Quota & Reset, and tracker reports. The active view chips can be cleared without opening the panel. Importance order ranks Critical, Quota & Reset, New Feature, then General; updates of different priorities are not merged into the same release group. The pinned tool control moves tools to the top of the tool list without changing the selected filter.

Since last visit compares item IDs to the feed observed at the previous visit, including new items on the same date. The first visit establishes a baseline. Bookmarks, pins and view preferences are stored only in this browser; clearing site data clears them. J and K move between visible updates, and B toggles the focused update's bookmark. Shortcuts do not run while typing or interacting with controls. Copy link to update creates a link that opens that item independently of the recipient's filters, provided their feed contains it. No reading state is shared through the link.

## Public service status

Latest shows a compact public status panel for selected tools. Sync checks the following official sources every five minutes while the watcher is running:

- OpenAI's Conversations and CLI components. Component disruptions are timed when AI News Tracker observes the change; this is not an independently attributed incident or its provider start time.
- Anthropic's Claude Code component and GitHub's Copilot and Copilot AI Model Providers components. Incidents are included only when the provider identifies a matching component. Duration uses the provider's start time where available.
- Google's Workspace public Gemini incident feed. “No active incidents reported” describes that feed, not guaranteed service health or Gemini CLI availability.

Unrecognized component data, failed checks and stale checks do not display as healthy. The last good data is retained, with its last successful check time shown. Providers' incident histories are bounded and may omit or delay reports. OpenAI's public incident history does not identify affected components, so unrelated provider incidents are not attributed to Codex CLI.

Expand Service status and enable status alerts to receive new incident and recovery notifications for selected supported tools. Activation takes a silent baseline; the first successful observation of a newly selected source is also silent. Notifications require browser permission and an open tab; background throttling, sleep, source lag and OS settings can delay or prevent them. Notifications are based on matching provider incidents, or observed component transitions for OpenAI. A report already resolved before the browser observes it is not replayed. Settings and deduplication state are local to the browser and separate from reset, Windows and Telegram alerts.

## Reset history and personal reminders

The reset monitor's per-tool timelines and interval buckets summarize only the locally retained public tracker reports. The sample size and number of intervals are shown; missing reports, duplicate or delayed tracker reports, and incomplete history can distort the distribution. These are historical observations, not predictions or account-specific reset times. Codex tracker confirmation and Antigravity announcement status retain their existing distinct confidence labels.

The calendar groups announcement dates in UTC. Each report also shows the browser's local time and Europe/Istanbul time. A personal reminder is a user-entered local date and time stored only in the browser; it does not read or infer your quota. Saving an optional browser alert requests notification permission. The tab must remain open; the reminder is delivered at most once when due and within 24 hours, subject to browser/OS scheduling. Clearing site data removes reminders and their delivery state. Adjustments to the device timezone affect how the saved instant is displayed.

## Pricing and model comparison

Open **Sources → Pricing comparison** for dated US individual USD plan observations and a local monthly budget estimate. Curated values are fixed observations with source links and dates; they are not live quotes. Copilot Pro and Pro+ are separately observed by the existing structured source, with the last successful check shown. Its price history begins with the first successful check after this feature is installed; an existing last observed price can seed it with that check's timestamp. Later changes preserve the earlier amount and display deltas. Failed checks retain previous values; historical values are not reconstructed from prose. Cursor's standalone price was not verifiable at the recorded source and is shown as unavailable. Verify all terms, taxes, geography, discounts, usage charges and current pricing with the provider.

Choose at most one subscription per provider or enter your own custom amount. The total is a USD monthly equivalent, using the unrounded annual amount divided by 12; annual plans are still billed upfront. Custom values and selections are stored only in this browser and are not provider observations. API model rows separately show dated standard uncached text input/output prices per million tokens and published total context windows. Other modes, rate tiers and output limits can differ; the 5.4 long-prompt qualification and the 4.1-mini shutdown date link to their sources. The countdown uses UTC calendar dates and does not assert an exact shutdown time.

## Custom notification rules and RSS

Under **RSS & Alerts**, Notification rules are off by default. Choose a tool and set each event to Off, Immediate or Daily digest, then enable rules. Event types are reset reports, structured price changes, conservatively detected named model launches, other release updates and supported official service incidents/recoveries. Classification is heuristic; a model rollout can be missed or misclassified. The initial live snapshot and first successful observation of each status source are silent. Only reports observed after activation are considered; older dated feed entries are not replayed. A matching custom reset or service rule suppresses the corresponding legacy **browser** notice to avoid duplicates; disabling that rule restores the legacy control. Windows and Telegram delivery remain independent and may duplicate browser notifications.

Service incidents default to a five-minute delay, configurable from one minute to one day. A fresh check must still report the incident active after the threshold. Brief incidents are dropped, and a recovery is sent only if its start was delivered by the rule. Quiet hours and digest time use the device's local timezone. Quiet hours hold notifications until they end; identical start and end times pause delivery until corrected. Daily digests show up to three headlines and the remaining count, at most once per local day. Queues are bounded to 300 events. Browser permission and an open tab are required; sleep, throttling, source gaps and notification settings can delay or prevent delivery. A crash after a notification is displayed but before state is saved can duplicate it. All rule settings, pending events and delivery state stay in the browser.

**Customize RSS** creates a shareable `/feed.xml` URL filtered by selected tools and event categories; no selection means all. The URL exposes its chosen filters to anyone who has it, so it contains no private bookmarks or credentials. Service status is not included in RSS. Model-event classification is the same conservative heuristic used by rules.

## Optional local summaries

Reading AI News Tracker requires no model, API key, or AI service. The sync uses deterministic extractive summaries by default. Gemini remains a separate opt-in API mode and can incur charges, as described above. A local Ollama model is another optional sync-host mode; it does not run in the reader's browser.

To use Ollama, have a suitable local model and daemon already available. Start the **Ollama daemon** with `OLLAMA_NO_CLOUD=1` in its environment, then set `OLLAMA_MODEL` in the sync host's `.env.local` or process environment to the installed local model name, for example `qwen3:4b`. Run `npm run sync -- --ollama`, or add `--watch` for a watcher. Do not combine `--ollama` with Gemini or mock mode. AI News Tracker does not download a model. Model names containing `cloud`, remote paths and URL-like names are rejected. The client only connects to `http://127.0.0.1:11434`, refuses redirects, checks local model metadata for a model architecture and rejects remote-model metadata; configuring the daemon to disable cloud access is still required. The daemon is a separate process, so setting its environment only on the sync command does not configure a daemon that is already running.

The local model may select only exact, non-overlapping excerpts from a source note. Invalid output, unavailable or unverifiable models fall back to deterministic extraction; plan comparisons stay deterministic. Status and reset sources are checked first. Local requests use a 30-second limit each and a shared 75-second budget per sync pass, with an offline circuit breaker. Long source checks and local processing can delay delivery during a pass. **Sources → Summary mode** shows the mode reported by the last published sync, accepted local summaries, fallback count and deterministic processing count; it does not expose model credentials. A successful connection does not establish that selected excerpts capture every qualification, so review the original source.

Release coverage also includes Goose, Kilo Code, Mistral Vibe, ComfyUI, Zed and DeepSeek's API updates. GitHub prereleases and entries without substantive notes are skipped; ComfyUI's newest short release placeholders may therefore produce no item. Original notes remain available in each update's Source notes. There, the optional Google and DuckDuckGo links send only the tool, version and displayed title when clicked. **Copy question** copies a practical-impact question including the official source URL; **Google AI Mode** opens an external page where you may paste it yourself. No search or AI request is made automatically by these controls.
