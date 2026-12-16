# Content manager sign-in Worker

This folder is an unmodified copy of [`sveltia-cms-auth`](https://github.com/sveltia/sveltia-cms-auth) (MIT). It lets
editors sign in to `/admin` with a GitHub account. It is deployed as its own Cloudflare Worker, `sveltia-cms-auth`, built
from this folder (Workers Builds, Root directory `auth-worker`).

- `src/index.js`: the upstream file, byte for byte. **Do not edit it here.** `UPSTREAM` records the commit and SHA-256 it
  was copied from, and CI fails if they stop matching.
- `wrangler.toml`: Worker name and entry point. `package.json` pins the Wrangler version used to deploy.

## What it does (reviewed 2026-12-15)

Redirects the editor to GitHub, checks a random token in a cookie to prevent forged sign-ins, exchanges GitHub's one-time
code for an access token using the GitHub App's secret, and passes the token back to the admin page **only if that page is
served from a hostname in `ALLOWED_DOMAINS`**. It stores nothing and contacts only github.com.

## Settings (Cloudflare > the Worker > Settings > Variables and Secrets)

| Name | Type | Value |
|---|---|---|
| `GITHUB_CLIENT_ID` | Text | The GitHub App's Client ID |
| `GITHUB_CLIENT_SECRET` | **Secret** | A client secret generated for the GitHub App |
| `ALLOWED_DOMAINS` | Text | Comma-separated hostnames of the site serving `/admin`, e.g. `pittsfordrobotics.org` |

## Updating the vendored copy

1. Read the upstream diff since the commit in `UPSTREAM` (`gh api repos/sveltia/sveltia-cms-auth/compare/<old>...main`).
2. Copy the new `src/index.js`, and update `commit`, `sha256` and `reviewed` in `UPSTREAM` in the same pull request.
3. Say in the pull request what changed upstream and who reviewed it.
