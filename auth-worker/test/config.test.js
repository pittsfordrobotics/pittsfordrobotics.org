import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
const value = (name) => toml.match(new RegExp(`^${name}\\s*=\\s*"([^"]*)"`, 'm'))?.[1];

test('ALLOWED_DOMAINS is set to real hostnames, never a bare wildcard', () => {
  const entries = (value('ALLOWED_DOMAINS') ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);

  assert.ok(entries.length > 0, 'ALLOWED_DOMAINS must list at least one hostname');
  assert.ok(!entries.includes('*'), 'a bare * would allow any site');

  for (const entry of entries) {
    assert.match(entry, /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/, `"${entry}" is not a hostname`);
  }
});

test('GITHUB_CLIENT_ID looks like a GitHub App client ID', () => {
  assert.match(value('GITHUB_CLIENT_ID') ?? '', /^Iv[0-9A-Za-z]{18,}$/);
});

test('the client secret is never committed in the config', () => {
  assert.ok(!/GITHUB_CLIENT_SECRET\s*=/.test(toml), 'GITHUB_CLIENT_SECRET must be a dashboard Secret, not in wrangler.toml');
  assert.ok(!/\b[0-9a-f]{40}\b/.test(toml), 'a 40-character hex string (the shape of a client secret) is in wrangler.toml');
});
