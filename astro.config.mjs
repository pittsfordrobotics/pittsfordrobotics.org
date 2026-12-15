// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import cspStyleHashes from './integrations/csp-style-hashes.mjs';

// https://astro.build/config
export default defineConfig({
	site: 'https://pittsfordrobotics.org',
	// Lists every built page automatically (so nobody has to remember to update a list), except the CMS.
	integrations: [sitemap({ filter: (page) => !new URL(page).pathname.startsWith('/admin') }), cspStyleHashes()],
	// Never inline scripts or styles into the HTML, so a strict Content-Security-Policy ('self' only) works.
	build: { inlineStylesheets: 'never' },
	vite: { build: { assetsInlineLimit: 0 } },
	// Fonts are downloaded at build time and served from our own domain (nothing is loaded from a font CDN
	// by visitors). Only the weights the CSS uses. Each one becomes a CSS variable, e.g. var(--font-poppins).
	fonts: [
		{ provider: fontProviders.fontsource(), name: 'Poppins', cssVariable: '--font-poppins', weights: [400, 600, 700], styles: ['normal'], subsets: ['latin'], fallbacks: ['system-ui', 'sans-serif'] },
		{ provider: fontProviders.fontsource(), name: 'Barlow', cssVariable: '--font-barlow', weights: [300], styles: ['normal'], subsets: ['latin'], fallbacks: ['system-ui', 'sans-serif'] },
		{ provider: fontProviders.fontsource(), name: 'Cabin', cssVariable: '--font-cabin', weights: [400, 700], styles: ['normal'], subsets: ['latin'], fallbacks: ['system-ui', 'sans-serif'] },
		{ provider: fontProviders.fontsource(), name: 'Arimo', cssVariable: '--font-arimo', weights: [700], styles: ['normal'], subsets: ['latin'], fallbacks: ['Arial', 'sans-serif'] },
	],
});
