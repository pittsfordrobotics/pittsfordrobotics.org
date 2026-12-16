import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { configProblems } from './config-checks.js';

const real = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
const good = `name = "x"\n[vars]\nALLOWED_DOMAINS = "pittsfordrobotics.org"\nGITHUB_CLIENT_ID = "Iv23liT4RbFwjZAO65qq"\n`;

test('the real wrangler.toml has no problems', () => {
  assert.deepEqual(configProblems(real), []);
});

test('the checker accepts a good config (so the checks below are meaningful)', () => {
  assert.deepEqual(configProblems(good), []);
});

const HEX = '0123456789abcdef0123456789abcdef01234567';

for (const [label, bad] of [
  ['an unquoted secret key', `${good}GITHUB_CLIENT_SECRET = "abc"\n`],
  ['a double-quoted secret key', `${good}"GITHUB_CLIENT_SECRET" = "abc"\n`],
  ['a single-quoted secret key', `${good}'GITHUB_CLIENT_SECRET' = 'abc'\n`],
  ['a lowercase secret key', `${good}github_client_secret = "abc"\n`],
  ['a dotted vars key', `${good}vars.GITHUB_CLIENT_SECRET = "abc"\n`],
  ['an inline vars table', `${good}vars = { GITHUB_CLIENT_SECRET = "abc" }\n`],
  ['an unexpected variable name', `${good}SOMETHING_ELSE = "1"\n`],
  ['a token-like name', `${good}API_TOKEN = "abc"\n`],
  ['a lowercase 40-character hex value', `${good}NOTE = "${HEX}"\n`],
  ['an uppercase 40-character hex value', `${good}NOTE = "${HEX.toUpperCase()}"\n`],
  ['a hex value hidden in the client ID', good.replace('Iv23liT4RbFwjZAO65qq', HEX.toUpperCase())],
  ['a bare wildcard allowlist', good.replace('pittsfordrobotics.org', '*')],
  ['an empty allowlist', good.replace('pittsfordrobotics.org', '')],
  ['a wildcard hidden among real hostnames', good.replace('pittsfordrobotics.org', 'pittsfordrobotics.org, *')],
  ['a missing client ID', good.replace(/GITHUB_CLIENT_ID.*\n/, '')],
]) {
  test(`rejects ${label}`, () => {
    assert.notDeepEqual(configProblems(bad), [], `expected a problem for: ${label}`);
  });
}

test('comments that merely mention the secret are fine', () => {
  assert.deepEqual(configProblems(`# Never put GITHUB_CLIENT_SECRET = "..." here\n${good}`), []);
});

test('ordinary inline comments do not break parsing', () => {
  const commented = `name = "x" # the Worker\n[vars] # settings\nALLOWED_DOMAINS = "pittsfordrobotics.org" # one site\nGITHUB_CLIENT_ID = "Iv23liT4RbFwjZAO65qq"  # public\n`;

  assert.deepEqual(configProblems(commented), []);
});

test('a # inside a quoted value is not treated as a comment', () => {
  assert.notDeepEqual(configProblems(good.replace('pittsfordrobotics.org', 'pittsfordrobotics.org#evil')), [], 'the # makes it not a hostname');
});

for (const [label, bad] of [
  ['in a full-line comment', `# ${HEX}\n${good}`],
  ['in an inline comment', good.replace('"pittsfordrobotics.org"', `"pittsfordrobotics.org" # ${HEX}`)],
  ['in an uppercase full-line comment', `# ${HEX.toUpperCase()}\n${good}`],
]) {
  test(`rejects a client-secret-shaped value ${label}`, () => {
    assert.notDeepEqual(configProblems(bad), []);
  });
}

test('a secret-like key hidden after an inline comment marker on another line is still found', () => {
  assert.notDeepEqual(configProblems(`${good}"GITHUB_CLIENT_SECRET" = "abc" # oops\n`), []);
});
