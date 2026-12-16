import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

const get = (path, env) => worker.fetch(new Request(`https://auth.example/${path}`), env, {});
const base = { GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret' };

for (const [label, value] of [
  ['missing', undefined],
  ['empty', ''],
  ['only blanks', ' , '],
  ['a bare wildcard', '*'],
  ['a wildcard among real entries', 'pittsfordrobotics.org, *'],
]) {
  test(`fails closed when ALLOWED_DOMAINS is ${label}`, async () => {
    const res = await get('auth?provider=github&site_id=evil.example', { ...base, ALLOWED_DOMAINS: value });

    assert.equal(res.status, 503);
    assert.equal(res.headers.get('location'), null, 'must not send anyone on to GitHub');
  });
}

test('the callback and token-refresh paths are closed too when unconfigured', async () => {
  assert.equal((await get('callback?code=x&state=y', base)).status, 503);
  const refresh = await worker.fetch(new Request('https://auth.example/auth', { method: 'POST', body: '{}' }), base, {});

  assert.equal(refresh.status, 503);
});

test('refuses a site that is not on the list', async () => {
  const res = await get('auth?provider=github&site_id=evil.example', { ...base, ALLOWED_DOMAINS: 'pittsfordrobotics.org' });

  assert.equal(res.headers.get('location'), null);
  assert.match(await res.text(), /UNSUPPORTED_DOMAIN|not allowed/);
});

test('lets a listed site start sign-in with GitHub', async () => {
  const res = await get('auth?provider=github&site_id=pittsfordrobotics.org', { ...base, ALLOWED_DOMAINS: 'pittsfordrobotics.org' });

  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /^https:\/\/github\.com\/login\/oauth\/authorize\?/);
  assert.match(res.headers.get('set-cookie'), /csrf-token=github_[0-9a-f]{32}/);
});

test('wildcard subdomain entries still work', async () => {
  const res = await get('auth?provider=github&site_id=site.workers.dev', { ...base, ALLOWED_DOMAINS: '*.workers.dev' });

  assert.equal(res.status, 302);
});

test('unknown paths are 404 once configured', async () => {
  assert.equal((await get('nope', { ...base, ALLOWED_DOMAINS: 'pittsfordrobotics.org' })).status, 404);
});
