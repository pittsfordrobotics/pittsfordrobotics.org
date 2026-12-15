// /api/events: the team calendar as sanitized JSON for the browser.
//
// Why this exists: Basecamp's feed sends no CORS headers, so browsers can't read it directly.
// This runs on our own domain, so the page calls it same-origin. It also keeps the feed URL
// (which contains an access token) in an environment variable, away from visitors and the repo.
//
// Caching: a copy is kept in Cloudflare's cache and treated as fresh for CALENDAR_CACHE_SECONDS (default 300). After
// that the next request refetches the feed. If Basecamp is down we serve the stale copy
// instead of an error, so the page never goes blank.
import { eventsFromICS } from '../src/lib/calendar-core.ts';

export interface Env {
	CALENDAR_ICS_URL?: string;
	/** How long a fetched copy counts as fresh. Optional; defaults to 300 (5 minutes). */
	CALENDAR_CACHE_SECONDS?: string;
}
interface Ctx {
	waitUntil(promise: Promise<unknown>): void;
}

const DEFAULT_FRESH_SECONDS = 300;
const KEEP_SECONDS = 24 * 60 * 60;

// Security headers for responses the Worker itself builds (the static _headers file doesn't cover them).
const BASE_HEADERS = {
	'x-content-type-options': 'nosniff',
	'referrer-policy': 'strict-origin-when-cross-origin',
	'cross-origin-resource-policy': 'same-origin',
	'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
};

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), {
		status,
		headers: {
			...BASE_HEADERS,
			'content-type': 'application/json; charset=utf-8',
			// Browsers may reuse a response for a minute; the edge copy is managed below.
			'cache-control': 'public, max-age=60',
			...extra,
		},
	});

const ageSeconds = (res: Response) => (Date.now() - Number(res.headers.get('x-generated-at') ?? 0)) / 1000;

// The stored copy is kept for a day as a fallback, but browsers must not reuse it for that long.
const fromCache = (hit: Response, browserSeconds: number, extra: Record<string, string> = {}) => {
	const headers = new Headers(hit.headers);
	headers.set('cache-control', `public, max-age=${browserSeconds}`);
	for (const [k, v] of Object.entries(extra)) headers.set(k, v);
	return new Response(hit.body, { status: 200, headers });
};

export async function handleEvents(request: Request, env: Env, ctx: Ctx): Promise<Response> {
	if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Method not allowed.' }, 405, { allow: 'GET, HEAD', 'cache-control': 'no-store' });
	const feedUrl = env.CALENDAR_ICS_URL;
	const freshSeconds = Number(env.CALENDAR_CACHE_SECONDS) > 0 ? Number(env.CALENDAR_CACHE_SECONDS) : DEFAULT_FRESH_SECONDS;
	if (!feedUrl) return json({ error: 'Calendar is not configured.' }, 503, { 'cache-control': 'no-store' });

	// The cache is best-effort: it isn't available everywhere (for example *.workers.dev).
	let cache: Cache | undefined;
	let key: Request | undefined;
	let stale: Response | undefined;
	try {
		cache = (caches as unknown as { default: Cache }).default;
		key = new Request(new URL('/api/events', request.url).toString());
		const hit = await cache.match(key);
		if (hit) {
			if (ageSeconds(hit) < freshSeconds) return fromCache(hit, 60);
			stale = hit;
		}
	} catch {
		cache = undefined;
	}

	try {
		const res = await fetch(feedUrl, { headers: { accept: 'text/calendar' }, signal: AbortSignal.timeout(8000) });
		if (!res.ok) throw new Error(`Feed returned HTTP ${res.status}`);
		const events = eventsFromICS(await res.text());
		const payload = JSON.stringify({ generatedAt: new Date().toISOString(), events });

		if (cache && key) {
			const copy = new Response(payload, {
				headers: {
					...BASE_HEADERS,
					'content-type': 'application/json; charset=utf-8',
					'cache-control': `public, max-age=${KEEP_SECONDS}`,
					'x-generated-at': String(Date.now()),
				},
			});
			ctx.waitUntil(cache.put(key, copy));
		}
		return new Response(payload, {
			headers: { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' },
		});
	} catch (err) {
		console.error('[events] refresh failed:', err instanceof Error ? err.message : err);
		if (stale) return fromCache(stale, 30, { 'x-stale': '1' });
		return json({ error: 'Calendar is temporarily unavailable.' }, 502, { 'cache-control': 'no-store' });
	}
}
