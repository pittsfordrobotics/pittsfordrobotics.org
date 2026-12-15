// Astro's <Font /> helper writes small inline <style> blocks (@font-face rules) into every page. Our
// Content-Security-Policy only allows styles from our own files ('self'), which blocks inline styles.
// Rather than allow all inline styles ('unsafe-inline'), this fingerprints (SHA-256) exactly the inline
// <style> blocks the build produced and adds those fingerprints to the policy in dist/_headers.
// Anything not in the build, such as an injected style, is still blocked.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

async function* htmlFiles(dir) {
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) yield* htmlFiles(path);
		else if (entry.name.endsWith('.html')) yield path;
	}
}

export default function cspStyleHashes() {
	return {
		name: 'csp-style-hashes',
		hooks: {
			'astro:build:done': async ({ dir, logger }) => {
				const root = fileURLToPath(dir);
				const hashes = new Set();
				for await (const file of htmlFiles(root)) {
					for (const [, css] of (await readFile(file, 'utf8')).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
						hashes.add(`'sha256-${createHash('sha256').update(css).digest('base64')}'`);
					}
				}
				const headersPath = join(root, '_headers');
				const headers = await readFile(headersPath, 'utf8');
				// The enforced policy line only (not the report-only one used for /admin/).
				const line = /^( {2}Content-Security-Policy: .*?style-src 'self')(;.*)$/m;
				if (!line.test(headers)) throw new Error(`[csp-style-hashes] Could not find "style-src 'self'" in the enforced policy in ${headersPath}.`);
				await writeFile(headersPath, headers.replace(line, `$1 ${[...hashes].sort().join(' ')}$2`));
				logger.info(`Allowed ${hashes.size} inline style block(s) in the Content-Security-Policy.`);
			},
		},
	};
}
