# pittsfordrobotics.org

Static site for FIRST Robotics Team 3181, built with [Astro](https://astro.build), edited through
[Sveltia CMS](https://github.com/sveltia/sveltia-cms) at `/admin`, and hosted on Cloudflare (a Worker serving the built site plus the live-calendar API).

## Who edits what

| Who | What | Where |
|---|---|---|
| Business/marketing | Sponsors, coaches & mentors, students, page text and images | `https://pittsfordrobotics.org/admin` |
| Programming | Layout, styles, components, CMS fields, calendar loader | This repo |
| Marketing (separately) | Events | The public calendar (ICS feed) |

Images uploaded in the CMS are resized and converted to WebP automatically at build time.
Editors never need to size anything.

## Local development

```sh
npm install
cp .env.example .env     # then fill in CALENDAR_ICS_URL (optional)
cp .env .dev.vars        # same value, for the local Cloudflare runtime (both files are gitignored)
npm run dev              # site only; the calendar is read when each page loads
npm run preview:live     # build, then serve it exactly as Cloudflare will (static site + /api/events Worker)
npm test                 # calendar parsing tests
```

## The calendar

The team calendar is an ICS feed (Basecamp). It reaches the page two ways:

1. **At build time.** `src/lib/calendar.ts` fetches the feed and bakes the events into the HTML.
   This is what visitors see first, and what stays on screen if anything below fails.
2. **Live, in the browser.** A small script on each page calls **`/api/events`**
   (`worker/events.ts`, a Cloudflare Worker on our own domain). The function fetches
   the feed, cleans it, and returns JSON. The page swaps it in, so new events appear without a rebuild.

Why a function: Basecamp sends no CORS headers, so a browser can't read the feed directly. Same-origin
calls to our own function avoid that, and the feed URL (which holds an access token) stays in a
server-side environment variable.

How it behaves:
- **Cached for 5 minutes** at the Cloudflare edge, so traffic doesn't hit Basecamp. Change this with the
  optional `CALENDAR_CACHE_SECONDS` variable.
- **If Basecamp is down**, the last good copy is served (up to a day old). If there is no copy yet, the
  function returns 502 and the page keeps its built-in list.
- **Cost:** the free Workers plan allows 100,000 function calls a day (static pages are free and
  unlimited) and 10 ms of CPU per call; parsing only happens on a cache miss.
- **Why a custom ICS parser (`src/lib/ics.ts`):** the general-purpose library we started with (node-ical)
  needed ~35 ms of CPU on its first call, over the 10 ms free-plan limit. The light parser takes ~3 ms cold
  and under 1 ms warm for a normal team calendar. It supports one-off events, UTC / time-zoned / all-day
  times, and simple repeating events (daily, weekly with days, monthly, yearly; INTERVAL, COUNT, UNTIL,
  EXDATE). A fancier repeat rule falls back to showing its first occurrence and logs a warning. The common
  US time zones are computed from the DST rule directly, since the first `Intl` time-zone lookup alone costs
  ~20 ms; everything else falls back to `Intl`.
- **Checking the parser:** `npm test` includes a comparison of the US zone rule against `Intl` for every hour
  from 2007 to 2045. To compare the whole parser against node-ical (a dev-only dependency) on real feeds:
  `ORACLE_ICS=/path/a.ics,/path/b.ics npm test` (don't commit feeds; they can contain private data). Each visit to the home or
  calendar page is one call.
- The shared parsing and cleaning code is `src/lib/calendar-core.ts` (with `src/lib/ics.ts` doing the
  parsing), used by the build, the tests, and the function. `src/lib/event-format.ts` renders the list for both the build and the browser, so they
  match exactly.
- Basecamp's private entry links and attachment file names are stripped from event descriptions.
  Only point this at a calendar that is entirely public.

Without `CALENDAR_ICS_URL` the calendar is simply empty (and the function returns 503). If it is set
and the feed fails at **build** time, the build fails on purpose, so a scheduled rebuild keeps the previous
good deployment instead of publishing an empty calendar.

## Using the CMS locally

Open `http://localhost:4321/admin/` while `npm run dev` is running, use a Chromium-based browser (Chrome,
Edge), click **Work with Local Repository**, and pick this project's folder. Edits write straight to the
files on disk, so no GitHub login is needed. (The GitHub sign-in only works after the setup checklist below.)

**Project in WSL?** In the folder picker, type the path with `\\wsl.localhost`, for example
`\\wsl.localhost\Ubuntu\home\<you>\projects\...\pittsfordrobotics.org`. The older `\\wsl$` form and mapped
drive letters get rejected with "contains system files"; the "Linux" entry Explorer shows isn't offered in
Chrome's or Edge's picker.

Config rules worth knowing (`public/admin/config.yml`): the top-level `media_folder`/`public_folder` must be
absolute from the repo root; the per-collection ones are relative to the collection's folder so uploads land
in `src/assets/` where Astro can optimize them. Optional fields left blank are written as `''`; the content
schema treats those as "not provided", so a blank box can't break the build.

## Build-time tooling (what each piece is for)

- `auth-worker/` is a separate Worker (the CMS sign-in helper), deployed on its own. It is vendored from upstream and
  protected by a CI hash check; see `auth-worker/README.md`.

- `npm run check` runs Astro's type checker (`@astrojs/check`): catches typos in props, missing fields and
  similar mistakes in `.astro` and TypeScript files. CI runs it on every pull request.
- **Dev toolbar > Audit** (the small bar at the bottom of the page during `npm run dev`) flags common accessibility
  and performance problems on the page you're viewing. Nothing to install.
- **Sitemap:** `@astrojs/sitemap` lists every built page automatically (except `/admin`) at `/sitemap-index.xml`, so
  new pages need no extra step. `robots.txt` is generated by `src/pages/robots.txt.ts`, which reads the site address
  from `astro.config.mjs`.
- **Fonts:** declared once in `astro.config.mjs` (`fonts`). Astro downloads them at build time and serves them from
  our own domain, so visitors never contact a font service. Each becomes a CSS variable (`--font-poppins`, ...). Add
  or remove a weight there, not in the CSS. The build needs internet access to fetch them.
- **Content-Security-Policy and the fonts:** Astro writes small inline `<style>` blocks for the fonts, which the
  strict policy in `public/_headers` would block. `integrations/csp-style-hashes.mjs` fingerprints exactly those
  blocks at build time and adds the fingerprints to the published policy (do not delete the `style-src 'self'` text
  it looks for; the build fails loudly if it can't find it).

## Photo descriptions (alt text)

Every informative photo needs a description for screen readers and search engines. Pages with a photo strip
or photo blocks (Home, Outreach) have a **Photo description (alt text)** field next to each photo; people
photos and sponsor logos use the person's or sponsor's name automatically. Banner and background photos are
decorative and need none. Photos inside page text use the Markdown form `![description](path)`.

Per-image metadata is switched on in `public/admin/config.yml` (`metadata: true`). In the CMS, an image's
**Edit Metadata** button saves its description in `.sveltia/media/` (commit that folder), and picking the same
image again fills the `alt` field automatically. The site only reads the `alt` fields in the content files, so
the description must end up in that field; the metadata just saves retyping.

If a photo has no description the build prints `[alt text] Page "..." is missing photo descriptions for: ...`.
It's a warning, not an error, so a half-finished edit still builds.

## Content model (`src/content.config.ts`)

- `sponsors`: name, tier (platinum, diamond, gold, silver, bronze: the levels in the sponsorship packet), logo, link, display order
- `mentors`: coaches and mentors (`role: coach | mentor`), photo, display order
- `students`: name, role, subteam, photo, display order
- `pages`: Markdown pages. `home.md` is the home page; every other file becomes `/<filename>/` (`sponsors.md`, if present, only supplies the Sponsors page banner).
  New pages need a nav link in `src/layouts/Base.astro`.

If you change a field, update `public/admin/config.yml` to match.

### Sponsor levels table

The table on the Sponsors page is data, not a picture: **Pages > Sponsors** has *Sponsor levels* (the columns, lowest to
highest, each with an amount) and *Sponsor benefits* (the rows). Each benefit lists the lowest level that gets it, and
every higher level gets it too. The level name must match one of the levels; the build warns
(`[sponsor levels] ...`) if it doesn't. The *tier* on each sponsor (above) is separate: it decides which group the
sponsor appears under.

## Deploying (one time)

The site is a Cloudflare **Worker with static assets**: `dist/` (the built site) is served directly and for free,
and the Worker in `worker/` only runs for `/api/*`. Config: `wrangler.toml`. Node is pinned in `.node-version`.

### 1. GitHub
1. The repo is `pittsfordrobotics/pittsfordrobotics.org` (private). Push this project to `main` and make `main` the
   default branch. Commit `.sveltia/media/` too if it exists (saved photo descriptions).
2. Use team-owned logins with two-factor authentication on GitHub, Cloudflare and Dynadot, and record who
   holds the recovery codes.
3. **Branch protection on `main`** (Settings > Branches): require a pull request and **1 approval**, and require
   the `CI` check to pass. This is what stops an edit from going live without a second pair of eyes.
4. Add editors with **write** access. Remove them when they graduate.
5. Repository secret `CLOUDFLARE_DEPLOY_HOOK_URL` (step 3 below) for the daily rebuild.

### 2. Cloudflare Worker (Workers Builds)
1. Workers & Pages > Create application > connect the GitHub repo. The Worker name must be `pittsfordrobotics`
   (it must match `name` in `wrangler.toml`).
2. Build command `npm run build`. Deploy command stays `npx wrangler deploy`. Production branch `main`.
3. Turn on **non-production branch builds** so every draft gets a preview URL.
4. Set `CALENDAR_ICS_URL` in **two places** (Cloudflare keeps them separate):
   - *Settings > Build > Build variables and secrets*: used by the build for the calendar baked into the HTML.
   - *Settings > Variables and Secrets* (runtime): used by `/api/events`. Add it as a **secret**.
   Optionally `CALENDAR_CACHE_SECONDS` (runtime) to change the 5-minute cache.
5. Settings > Builds > **Deploy Hooks**: create one for `main`, and save its URL as the GitHub secret above.
   `.github/workflows/scheduled-rebuild.yml` calls it daily.
6. Restrict preview URLs with Cloudflare Access (Zero Trust, free for small teams): previews show unpublished edits.
7. After the first deploy, open the `*.workers.dev` address and check every page and `/api/events`.

### 3. Domain and DNS
1. Before changing anything, **export the current DNS records** at Dynadot and Wix. Keep any email records
   (MX, SPF, DKIM); remove Wix-specific ones.
2. Add the domain to Cloudflare and switch the nameservers at Dynadot (lower the TTL a day earlier).
   The registration can stay at Dynadot until renewal; a transfer adds a year to the current expiry, so do not
   renew at Dynadot first. A transfer needs the domain unlocked and an auth code, and fails within 60 days
   of a previous registration or transfer. Start it a week or two before expiry.
3. Worker > Settings > Domains & Routes: add custom domains `pittsfordrobotics.org` and `www.pittsfordrobotics.org`,
   and redirect `www` to the bare domain.
4. Check `https://pittsfordrobotics.org/api/events` twice: the same `generatedAt` both times means the edge cache
   works (the Cache API only works on custom domains, not `workers.dev`).

### 4. CMS login (GitHub App + the sign-in Worker in `auth-worker/`)

Editors sign in to `/admin` with a GitHub account. A small second Worker (`auth-worker/`, an unmodified, reviewed copy of
[`sveltia-cms-auth`](https://github.com/sveltia/sveltia-cms-auth); see `auth-worker/README.md`) completes the sign-in. It
uses a **GitHub App**, which can only reach the repositories it is installed on, with just these permissions: contents
(read/write), pull requests (read/write), metadata (read). It has no access to workflows.

Until DNS is on Cloudflare, use the Worker's `workers.dev` address; switch to `auth.pittsfordrobotics.org` later (step 7).

1. **Deploy the Worker.** Cloudflare > Workers & Pages > Create application > the same repo. Worker name
   `sveltia-cms-auth`, **Path (root directory) `auth-worker`**, build command empty, deploy command `npx wrangler deploy`.
   Its address will be `https://sveltia-cms-auth.<account-subdomain>.workers.dev`. Optionally set build watch paths so
   changes elsewhere don't redeploy it.
2. **Register the GitHub App** (org owner). Open
   `https://github.com/organizations/pittsfordrobotics/settings/apps/new?name=Pittsford+Robotics+CMS+Login&url=https://github.com/pittsfordrobotics/pittsfordrobotics.org&webhook_active=false&contents=write&pull_requests=write`
   and then check each field:
   - Callback URL: `https://sveltia-cms-auth.<account-subdomain>.workers.dev/callback`. Keep **only one** callback URL
     at a time: the Worker does not tell GitHub where to return, so GitHub uses the first one listed, and it must be on the
     same address that started the sign-in (the anti-forgery cookie is set on that address).
   - **Expire user authorization tokens: checked.** Request user authorization during installation: unchecked.
     Device flow: unchecked. Webhook active: unchecked.
   - Permissions: Contents read/write, Pull requests read/write, Metadata read-only, **Workflows: no access**.
   - Where can it be installed: **Only on this account**.
3. **Install the App** on the organization with **Only select repositories** and choose only
   `pittsfordrobotics/pittsfordrobotics.org`. Then, in the App's settings, copy the **Client ID** and generate a **client secret**.
4. **Set the Worker's settings.** The non-secret ones are in `auth-worker/wrangler.toml` under `[vars]`:
   `GITHUB_CLIENT_ID` (public) and `ALLOWED_DOMAINS` (the hostnames that serve `/admin`, comma separated; currently the
   `workers.dev` address, add `pittsfordrobotics.org` at launch). Change them with a pull request. The one secret,
   `GITHUB_CLIENT_SECRET`, is set in the dashboard (the sign-in Worker > Settings > Variables and Secrets, type
   **Secret**) and never goes in the repo. Deploy.
5. **Give editors access.** Create an org team (for example `Editors`) with **Write** permission on the repo and add
   people to it. Anyone with write access can sign in; they authorize the App once, on first sign-in.
6. **Test** at `https://<site>/admin/`: Sign in with GitHub, edit something, and confirm the draft pull request, the CI check,
   the approval by a second person and the publish. Then change `/admin/*` in `public/_headers` from
   `Content-Security-Policy-Report-Only` to enforced `Content-Security-Policy` once the console shows no violations.
7. **When the domain is on Cloudflare:** add the custom domain `auth.pittsfordrobotics.org` to the sign-in Worker, then
   *replace* the GitHub App's callback URL with `https://auth.pittsfordrobotics.org/callback` (don't just add a second one;
   the first one wins, and a callback on a different address than the one that started sign-in fails with
   `CSRF_DETECTED`). In the same change set `base_url` in `public/admin/config.yml` to `https://auth.pittsfordrobotics.org`
   and add `pittsfordrobotics.org` to `ALLOWED_DOMAINS` in `auth-worker/wrangler.toml`. Merge and deploy together so sign-in
   isn't broken in between.

If some editors can't have GitHub accounts, upstream's [Sveltia CMS Additions](https://sveltiacms.app/en/docs/additions)
adds sign-in with a username and password. That is a heavier service (its own database); see upstream's migration notes
before choosing it.

## Publishing flow

`/admin` uses Sveltia's **approval workflow** (`publish_mode: editorial_workflow`).
1. An editor saves a page or entry. The CMS creates a branch `cms/<collection>/<name>` and opens a **draft pull
   request**. Nothing touches `main` yet.
2. Cloudflare builds a preview of that branch; CI runs the tests and a build on the pull request.
3. The editor moves it to **In review**. A second person (marketing lead or programmer) checks the preview, then
   either sets it to **Ready** in the CMS (this approves the pull request) or approves on GitHub.
4. **Publish** merges the pull request, which deploys. Branch protection requires the approval, so an editor can't
   approve their own change.
5. If a draft is wrong, delete it (the CMS closes the pull request); `main` was never affected.

## Known unverified items (check these after the first deploy)

- **GitHub sign-in and the approval workflow** (draft pull request, review, publish) have not been run end to end;
  they need the repo and the login Worker. Local-repository mode was tested.
- **Workers Builds** has not run yet: confirm the build picks up Node 24 from `.node-version`, and that
  `CALENDAR_ICS_URL` is set as both a build variable and a runtime secret (the two are separate).
- **The edge cache for `/api/events`** only works on a custom domain, and the free plan's 10 ms CPU limit is only
  enforced on Cloudflare. Check the Worker's CPU time in the dashboard after launch.
- **`/admin/*` has a report-only Content-Security-Policy** until the GitHub flow is tested (see `public/_headers`).
- **Image thumbnails and the "Edit Metadata" button** in the CMS: confirm they appear for photos stored with relative
  paths (`../../assets/...`). If you only see a file icon, tell a programmer.
- `npm audit` reports moderate advisories in `svgo`/`css-what` (an Astro build-time dependency). The suggested fix
  downgrades Astro, so it was not applied; Dependabot will propose the real fix when Astro ships it.
- The CMS (`@sveltia/cms`) is bundled into the site and pinned to an exact version. Update it by merging
  Dependabot's pull request after checking `/admin` still loads and the CI build passes.
