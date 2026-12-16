# Content manager sign-in Worker

This folder is an unmodified copy of [`sveltia-cms-auth`](https://github.com/sveltia/sveltia-cms-auth) (MIT). It lets
editors sign in to `/admin` with a GitHub account. It is deployed as its own Cloudflare Worker, `sveltia-cms-auth`, built
from this folder (Workers Builds, Root directory `auth-worker`).

- `src/index.js`: the upstream file, byte for byte. **Do not edit it here.** `UPSTREAM` records the commit and SHA-256 it
  was copied from, and CI fails if they stop matching.
- `src/worker.js`: **the entry point that is actually deployed.** A short wrapper that refuses every request unless
  `ALLOWED_DOMAINS` lists at least one hostname (and isn't a bare `*`). Upstream treats an empty list as "allow any
  site", which would let an attacker's page receive an editor's token; the wrapper makes that fail closed. Tests are in
  `test/` and run with `npm test` at the repo root.
- `wrangler.toml`: Worker name, entry point and the non-secret settings (`[vars]`: `ALLOWED_DOMAINS`, `GITHUB_CLIENT_ID`).
  Deploys apply these, so change them with a pull request, not in the dashboard. `package.json` pins the Wrangler
  version used to deploy.

## What it does (reviewed 2026-12-15)

Redirects the editor to GitHub, checks a random token in a cookie to prevent forged sign-ins, exchanges GitHub's one-time
code for an access token using the GitHub App's secret, and passes the token back to the admin page **only if that page is
served from a hostname in `ALLOWED_DOMAINS`**. It stores nothing and contacts only github.com.

## Settings

| Name | Where | Value |
|---|---|---|
| `GITHUB_CLIENT_ID` | `wrangler.toml` `[vars]` | The GitHub App's Client ID (public) |
| `GITHUB_CLIENT_SECRET` | **Dashboard, as a Secret** (Cloudflare > the Worker > Settings > Variables and Secrets) | A client secret generated for the GitHub App. Never commit it. |
| `ALLOWED_DOMAINS` | `wrangler.toml` `[vars]` | **Required.** Comma-separated hostnames of the site serving `/admin`, e.g. `pittsfordrobotics.org`. Without it, sign-in is refused. |

## Updating the vendored copy

1. Read the upstream diff since the commit in `UPSTREAM` (`gh api repos/sveltia/sveltia-cms-auth/compare/<old>...main`).
2. Copy the new `src/index.js`, and update `commit`, `sha256` and `reviewed` in `UPSTREAM` in the same pull request.
3. Say in the pull request what changed upstream and who reviewed it.
