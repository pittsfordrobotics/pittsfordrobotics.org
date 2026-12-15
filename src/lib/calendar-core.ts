// Pure ICS parsing and cleaning. No Node-only or Astro APIs, so the same code runs
// in the static build, in tests, and in the Cloudflare Pages Function.
import { occurrencesBetween, parseEvents } from './ics.ts';

export interface CalendarEvent {
	uid: string;
	title: string;
	start: Date;
	end: Date;
	allDay: boolean;
	location?: string;
	description?: string;
}

export interface Options {
	from?: Date;
	to?: Date;
	limit?: number;
}

const DAY = 24 * 60 * 60 * 1000;

const text = (value: unknown): string | undefined => {
	const s = typeof value === 'string' ? value.trim() : '';
	return s || undefined;
};

// Basecamp stuffs the private entry link (and attachment file names like [flyer.pdf]) into DESCRIPTION.
// They need a login or point at files we don't publish, so they never reach the site.
const cleanDescription = (value: unknown): string | undefined =>
	text(value)
		?.replace(/https?:\/\/\S*basecamp\.com\S*/gi, '')
		.replace(/\[[^\]\n]*\.[a-z0-9]{2,5}\]/gi, '')
		.replace(/\n{3,}/g, '\n\n')
		.trim() || undefined;

/**
 * Parse ICS text into upcoming events. The source URL property is deliberately dropped:
 * Basecamp links need a login and are useless to visitors.
 */
export function eventsFromICS(body: string, { from = new Date(), to, limit }: Options = {}): CalendarEvent[] {
	const end = to ?? new Date(from.getTime() + 365 * DAY);
	const out: CalendarEvent[] = occurrencesBetween(parseEvents(body), from.getTime(), end.getTime()).map((o) => ({
		uid: `${o.uid}@${new Date(o.start).toISOString()}`,
		title: text(o.summary) ?? 'Untitled event',
		start: new Date(o.start),
		end: new Date(o.end),
		allDay: o.allDay,
		location: text(o.location),
		description: cleanDescription(o.description),
	}));
	out.sort((a, b) => a.start.getTime() - b.start.getTime());
	return limit ? out.slice(0, limit) : out;
}
