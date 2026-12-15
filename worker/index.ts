// Cloudflare Worker entry. The static site (dist/) is served by Cloudflare directly and for free;
// this Worker only runs for the paths listed in `run_worker_first` in wrangler.toml (/api/*).
import { handleEvents, type Env as EventsEnv } from './events.ts';

interface Env extends EventsEnv {
	ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
	async fetch(request: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (pathname === '/api/events') return handleEvents(request, env, ctx);
		// Anything else under /api/ is not ours; everything outside it never reaches this Worker.
		if (pathname.startsWith('/api/')) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
		return env.ASSETS.fetch(request);
	},
};
