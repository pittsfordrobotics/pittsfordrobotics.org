// Checks for auth-worker/wrangler.toml, kept separate from the test file so the checks themselves can be tested.
//
// The file is parsed with a real TOML parser and the *result* is compared with an allow-list, so TOML syntax tricks
// (dotted keys, inline tables, quoted keys, comments) cannot hide anything: whatever form a setting is written in, it
// shows up in the parsed object, and anything that is not on the list is a problem.
import { parse } from 'smol-toml';

export const ALLOWED_VAR_NAMES = ['ALLOWED_DOMAINS', 'GITHUB_CLIENT_ID'];

// The only top-level settings the file may contain. Anything else (env, kv_namespaces, keep_vars, ...) must be a
// deliberate change to this list.
const ALLOWED_TOP_LEVEL_KEYS = ['name', 'main', 'compatibility_date', 'previews', 'vars'];

// Sign-in may only be allowed for sites under domains the team owns. A deny-list of "bad" domains (shared hosts, public
// suffixes like co.uk or com.au) can never be complete, so this is an allow-list instead: every entry must be one of
// these domains or a subdomain of one, whether it is an exact hostname or a wildcard (*.example.org).
// To serve /admin from another domain, add it here in the same pull request that changes ALLOWED_DOMAINS.
export const OWNED_DOMAINS = ['pittsfordrobotics.org', 'pittsfordrobotics3181.workers.dev'];

const isOwned = (host) => OWNED_DOMAINS.some((owned) => host === owned || host.endsWith(`.${owned}`));
const isValidLabel = (label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Find anything in the config that should not be there.
 * @param {string} toml - File contents.
 * @returns {string[]} Problems found; empty if the file is fine.
 */
export const configProblems = (toml) => {
  /** @type {Record<string, unknown>} */
  let config;

  try {
    config = parse(toml);
  } catch (error) {
    return [`wrangler.toml is not valid TOML: ${error instanceof Error ? error.message : error}`];
  }

  const problems = [];

  for (const key of Object.keys(config)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.includes(key)) {
      problems.push(`unexpected setting "${key}" (allowed: ${ALLOWED_TOP_LEVEL_KEYS.join(', ')}); environments and bindings are not used here`);
    }
  }

  // The entry point must stay the wrapper that fails closed, never the unwrapped upstream file.
  if (config.name !== 'sveltia-cms-auth') problems.push('name must be "sveltia-cms-auth" (it has to match the Worker in Cloudflare)');
  if (config.main !== 'src/worker.js') problems.push('main must be "src/worker.js": pointing it at src/index.js would skip the fail-closed wrapper');
  if (!isPlainObject(config.previews) || Object.keys(config.previews).length > 0) problems.push('previews must be an empty table (previews = { })');

  const vars = isPlainObject(config.vars) ? config.vars : {};

  if (!isPlainObject(config.vars)) problems.push('a [vars] table is required');

  for (const [name, value] of Object.entries(vars)) {
    if (!ALLOWED_VAR_NAMES.includes(name)) {
      problems.push(`unexpected variable "${name}" (only ${ALLOWED_VAR_NAMES.join(', ')} may be set here; secrets belong in the Cloudflare dashboard)`);
    } else if (typeof value !== 'string') {
      problems.push(`${name} must be a string`);
    }
  }

  // Secret-shaped values: a client secret is 40 hex characters. Checked against the raw file, comments included,
  // because a credential in a comment is still committed.
  if (/\b[0-9a-f]{40}\b/i.test(toml)) problems.push('a 40-character hex string (the shape of a client secret) is in the file, possibly in a comment');

  const domains = (typeof vars.ALLOWED_DOMAINS === 'string' ? vars.ALLOWED_DOMAINS : '').split(',').map((entry) => entry.trim()).filter(Boolean);

  if (domains.length === 0) problems.push('ALLOWED_DOMAINS must list at least one hostname');
  if (domains.includes('*')) problems.push('ALLOWED_DOMAINS must not be a bare wildcard');

  for (const entry of domains.filter((item) => item !== '*')) {
    const wildcard = entry.startsWith('*.');
    const host = wildcard ? entry.slice(2) : entry;
    const labels = host.split('.');

    if (host.length > 253 || labels.length < 2 || !labels.every(isValidLabel)) {
      problems.push(`"${entry}" in ALLOWED_DOMAINS is not a valid hostname (lowercase letters, digits and hyphens; no port, scheme or path)`);
    } else if (!isOwned(host)) {
      problems.push(`"${entry}" in ALLOWED_DOMAINS is not under a domain the team owns (${OWNED_DOMAINS.join(', ')}); add the domain to OWNED_DOMAINS if that is intended`);
    }
  }

  if (!/^Iv[0-9A-Za-z]{18,}$/.test(String(vars.GITHUB_CLIENT_ID ?? ''))) problems.push('GITHUB_CLIENT_ID does not look like a GitHub App client ID');

  return problems;
};
