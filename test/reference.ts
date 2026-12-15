// The previous implementation, built on node-ical. Kept only to cross-check the light parser
// (see oracle.test.ts); node-ical is a dev dependency and is not shipped to the site or function.
import ical, { type VEvent } from 'node-ical';
import type { CalendarEvent, Options } from '../src/lib/calendar-core.ts';

const DAY = 24 * 60 * 60 * 1000;
const text = (v: unknown): string | undefined => {
	const raw = typeof v === 'object' && v !== null && 'val' in v ? (v as { val: unknown }).val : v;
	const s = typeof raw === 'string' ? raw.trim() : '';
	return s || undefined;
};
const pinAllDay = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));

export function referenceEvents(body: string, { from = new Date(), to }: Options = {}): CalendarEvent[] {
	const end = to ?? new Date(from.getTime() + 365 * DAY);
	const out: CalendarEvent[] = [];
	for (const item of Object.values(ical.parseICS(body))) {
		if (!item || item.type !== 'VEVENT') continue;
		const event = item as VEvent;
		if (event.recurrenceid) continue;
		for (const inst of ical.expandRecurringEvent(event, { from, to: end, expandOngoing: true })) {
			out.push({
				uid: `${event.uid}@${inst.start.toISOString()}`,
				title: text(inst.summary) ?? 'Untitled event',
				start: inst.isFullDay ? pinAllDay(inst.start) : inst.start,
				end: inst.isFullDay ? pinAllDay(inst.end) : inst.end,
				allDay: inst.isFullDay,
				location: text(event.location),
			});
		}
	}
	return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
