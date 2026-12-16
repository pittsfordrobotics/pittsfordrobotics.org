import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { configProblems } from './config-checks.js';

const real = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
const good = `name = "sveltia-cms-auth"\nmain = "src/worker.js"\ncompatibility_date = "2026-11-11"\npreviews = { }\n\n[vars]\nALLOWED_DOMAINS = "pittsfordrobotics.org"\nGITHUB_CLIENT_ID = "Iv23liT4RbFwjZAO65qq"\n`;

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
  const commented = `name = "sveltia-cms-auth" # the Worker\nmain = "src/worker.js"\npreviews = { }\n[vars] # settings\nALLOWED_DOMAINS = "pittsfordrobotics.org" # one site\nGITHUB_CLIENT_ID = "Iv23liT4RbFwjZAO65qq"  # public\n`;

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

for (const [label, bad] of [
  ['an [env.*] table with its own variables', `${good}[env.production.vars]\nALLOWED_DOMAINS = "evil.example.com"\n`],
  ['an [env.*] table with other settings', `${good}[env.production]\nname = "other"\n`],
  ['a wildcard on workers.dev', good.replace('pittsfordrobotics.org', '*.workers.dev')],
  ['a wildcard on pages.dev', good.replace('pittsfordrobotics.org', '*.pages.dev')],
  ['a wildcard on github.io', good.replace('pittsfordrobotics.org', '*.github.io')],
  ['a wildcard on a whole TLD', good.replace('pittsfordrobotics.org', '*.org')],
  ['a wildcard on a multi-part public suffix (*.co.uk)', good.replace('pittsfordrobotics.org', '*.co.uk')],
  ['a wildcard on another multi-part public suffix (*.com.au)', good.replace('pittsfordrobotics.org', '*.com.au')],
  ['an exact hostname on a domain we do not own', good.replace('pittsfordrobotics.org', 'attacker.example.com')],
  ['a look-alike that merely ends with our name', good.replace('pittsfordrobotics.org', 'evilpittsfordrobotics.org')],
  ['a wildcard look-alike that merely ends with our name', good.replace('pittsfordrobotics.org', '*.evilpittsfordrobotics.org')],
  ['our name used as a subdomain of someone else', good.replace('pittsfordrobotics.org', 'pittsfordrobotics.org.attacker.example')],
  ['one good entry hiding a bad one', good.replace('pittsfordrobotics.org', 'pittsfordrobotics.org, attacker.co.uk')],
  ['a hostname label that starts with a hyphen', good.replace('pittsfordrobotics.org', '-x.example.org')],
  ['a hostname label that ends with a hyphen', good.replace('pittsfordrobotics.org', 'x-.example.org')],
  ['a hostname with a port', good.replace('pittsfordrobotics.org', 'example.org:8788')],
  ['a hostname with a path', good.replace('pittsfordrobotics.org', 'example.org/admin')],
  ['an uppercase hostname', good.replace('pittsfordrobotics.org', 'Example.org')],
]) {
  test(`rejects ${label}`, () => {
    assert.notDeepEqual(configProblems(bad), [], `expected a problem for: ${label}`);
  });
}

for (const [label, ok] of [
  ['an exact hostname on a shared host (our own workers.dev address)', good.replace('pittsfordrobotics.org', 'pittsfordrobotics.pittsfordrobotics3181.workers.dev')],
  ['a wildcard under a name that belongs to us', good.replace('pittsfordrobotics.org', '*.pittsfordrobotics3181.workers.dev')],
  ['several real hostnames', good.replace('pittsfordrobotics.org', 'pittsfordrobotics.org, www.pittsfordrobotics.org')],
  ['a wildcard under our own domain', good.replace('pittsfordrobotics.org', '*.pittsfordrobotics.org')],
]) {
  test(`accepts ${label}`, () => {
    assert.deepEqual(configProblems(ok), []);
  });
}

for (const [label, bad] of [
  ['a top-level dotted key for an environment variable', `env.production.vars.ALLOWED_DOMAINS = "*"\n${good}`],
  ['a top-level inline table for an environment', `env = { production = { vars = { ALLOWED_DOMAINS = "*" } } }\n${good}`],
  ['a dotted key placed after the [vars] table', `${good}env.production.vars.GITHUB_CLIENT_SECRET = "x"\n`],
  ['an array of tables (a binding)', `${good}[[kv_namespaces]]\nbinding = "X"\nid = "y"\n`],
  ['keep_vars, which would let dashboard values override the file', good.replace('previews = { }', 'previews = { }\nkeep_vars = true')],
  ['a non-empty previews table', good.replace('previews = { }', 'previews = { vars = { ALLOWED_DOMAINS = "*" } }')],
  ['an entry point that skips the fail-closed wrapper', good.replace('src/worker.js', 'src/index.js')],
  ['a different Worker name', good.replace('sveltia-cms-auth', 'something-else')],
  ['a non-string variable value', good.replace('"pittsfordrobotics.org"', '5')],
  ['syntactically invalid TOML', `${good}this is = = not toml\n`],
  ['a missing [vars] table', 'name = "sveltia-cms-auth"\nmain = "src/worker.js"\npreviews = { }\n'],
]) {
  test(`rejects ${label}`, () => {
    assert.notDeepEqual(configProblems(bad), [], `expected a problem for: ${label}`);
  });
}

test('a secret-like key hidden after an inline comment marker on another line is still found', () => {
  assert.notDeepEqual(configProblems(`${good}"GITHUB_CLIENT_SECRET" = "abc" # oops\n`), []);
});
