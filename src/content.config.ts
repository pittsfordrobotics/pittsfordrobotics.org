import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Images referenced with image() are resized and converted at build time,
// so editors can upload any size without thinking about it.

// The CMS writes an empty value (`url: ''`, `photo: ''`) when an optional field is left blank.
// Treat that as "not provided" so a blank box can never break the build.
const blankToUndefined = (value: unknown) => (value === '' || value === null ? undefined : value);

const sponsors = defineCollection({
	loader: glob({ pattern: '**/*.md', base: './src/content/sponsors' }),
	schema: ({ image }) =>
		z.object({
			name: z.string(),
			tier: z.enum(['platinum', 'diamond', 'gold', 'silver', 'bronze']),
			logo: image(),
			url: z.preprocess(blankToUndefined, z.url({ protocol: /^https?$/ }).optional()),
			order: z.number().default(100),
		}),
});

const students = defineCollection({
	loader: glob({ pattern: '**/*.md', base: './src/content/students' }),
	schema: ({ image }) =>
		z.object({
			name: z.string(),
			role: z.string().optional(),
			subteam: z.string().optional(),
			photo: z.preprocess(blankToUndefined, image().optional()),
			order: z.number().default(100),
		}),
});

const mentors = defineCollection({
	loader: glob({ pattern: '**/*.md', base: './src/content/mentors' }),
	schema: ({ image }) =>
		z.object({
			name: z.string(),
			role: z.enum(['coach', 'mentor']).default('mentor'),
			title: z.string().optional(),
			photo: z.preprocess(blankToUndefined, image().optional()),
			order: z.number().default(100),
		}),
});

const pages = defineCollection({
	loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
	schema: ({ image }) =>
		z
			.object({
				title: z.string(),
				description: z.string().optional(),
				subtitle: z.string().optional(),
				hero: z.preprocess(blankToUndefined, image().optional()),
				tone: z.enum(['pink', 'white']).default('pink'),
				hideTitle: z.boolean().default(false),
				bannerSize: z.enum(['normal', 'large']).default('normal'),
				// Home page photo strip and full-width image band with overlay text.
				gallery: z.array(z.object({ image: image(), alt: z.string().default('') })).optional(),
				band: z.preprocess(
					(v) => (v && typeof v === 'object' && !(v as { image?: unknown }).image ? undefined : blankToUndefined(v)),
					z.object({ image: image(), text: z.string() }).optional(),
				),
				// Repeating blocks below the page text: 2-column cards, or alternating photo/text rows.
				// Sponsor levels table (Sponsors page): the levels left to right, and for each benefit the lowest
				// level that gets it. Higher levels include everything below them.
				levels: z.array(z.object({ name: z.string(), amount: z.string().optional() })).optional(),
				benefits: z.array(z.object({ text: z.string(), from: z.string() })).optional(),
				sectionsTitle: z.string().optional(),
				sectionsStyle: z.enum(['cards', 'alternating']).default('cards'),
				sections: z
					.array(z.object({ title: z.string(), text: z.string(), image: z.preprocess(blankToUndefined, image().optional()), alt: z.string().default('') }))
					.optional(),
			})
			.transform((data) => {
				// An image without a description is invisible to screen readers and search engines.
				// Warn (never fail) so a half-finished edit still builds.
				const missing = [
					...(data.gallery ?? []).map((g, i) => (g.alt.trim() ? '' : `photo strip item ${i + 1}`)),
					...(data.sections ?? []).map((s) => (s.image && !s.alt.trim() ? `block "${s.title}"` : '')),
				].filter(Boolean);
				const levelNames = (data.levels ?? []).map((l) => l.name.trim().toLowerCase());
				for (const b of data.benefits ?? []) {
					if (!levelNames.includes(b.from.trim().toLowerCase())) {
						console.warn(`[sponsor levels] Page "${data.title}": the benefit "${b.text}" starts at "${b.from}", which is not one of the levels (${levelNames.join(', ')}).`);
					}
				}
				if (missing.length) console.warn(`[alt text] Page "${data.title}" is missing photo descriptions for: ${missing.join(', ')}`);
				return data;
			}),
});

export const collections = { sponsors, students, mentors, pages };
