import { eventsFromICS, type CalendarEvent, type Options } from './calendar-core';

export { eventsFromICS };
export type { CalendarEvent };

/**
 * Fetch the team calendar at build time. The live site refreshes it in the browser through
 * the /api/events Pages Function; this copy is what visitors see first (and if JS or the
 * function fails).
 *
 * - No CALENDAR_ICS_URL: warn and return nothing, so local dev works untouched.
 * - URL set but fetch fails: throw. A scheduled rebuild should fail and leave the
 *   previous deployment up rather than publish an empty calendar.
 */
export async function getEvents(options: Options = {}): Promise<CalendarEvent[]> {
	const url = process.env.CALENDAR_ICS_URL ?? import.meta.env?.CALENDAR_ICS_URL;
	if (!url) {
		console.warn('[calendar] CALENDAR_ICS_URL is not set; the calendar will be empty.');
		return [];
	}
	const res = await fetch(url, { headers: { accept: 'text/calendar' } });
	if (!res.ok) throw new Error(`[calendar] Feed returned HTTP ${res.status}`);
	return eventsFromICS(await res.text(), options);
}
