// Entry point for the sign-in Worker: a thin wrapper around the unmodified upstream file (./index.js).
//
// Upstream treats an empty ALLOWED_DOMAINS as "allow any site", which would let an attacker's page open the sign-in
// popup and receive an editor's token. For a site with one known hostname that default is the wrong way round, so
// this wrapper fails closed: unless ALLOWED_DOMAINS lists at least one hostname (and is not a bare "*"), every
// request is refused. It also covers the case where a deployment accidentally wipes the variable.
import upstream from './index.js';

const allowList = (env) =>
  (env.ALLOWED_DOMAINS ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

const isSafelyConfigured = (env) => {
  const entries = allowList(env);

  return entries.length > 0 && !entries.includes('*');
};

export default {
  /**
   * @param {Request} request - HTTP request.
   * @param {{ [key: string]: string }} env - Environment variables.
   * @param {unknown} ctx - Execution context.
   * @returns {Promise<Response>} HTTP response.
   */
  async fetch(request, env, ctx) {
    if (!isSafelyConfigured(env)) {
      return new Response('Sign-in is disabled: set ALLOWED_DOMAINS to the hostname(s) that serve /admin.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain;charset=UTF-8', 'Cache-Control': 'no-store' },
      });
    }

    return upstream.fetch(request, env, ctx);
  },
};
