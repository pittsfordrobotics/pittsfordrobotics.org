// One renderer for the event list, used at build time (Astro) and in the browser (live update),
// so the two can never drift apart. Input dates may be Dates or ISO strings (from /api/events).

export interface EventLike {
	title: string;
	start: string | Date;
	allDay: boolean;
	location?: string;
	description?: string;
}

const TZ = 'America/New_York';
const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: TZ });
const time = new Intl.DateTimeFormat('en-US', { timeStyle: 'short', timeZone: TZ });
// All-day events are pinned to UTC midnight; format them in UTC so they never shift a day.
const allDayFmt = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' });

const escapeHtml = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function eventsToHtml(events: EventLike[], limit?: number, headingLevel: 2 | 3 = 3): string {
	const shown = limit ? events.slice(0, limit) : events;
	if (shown.length === 0) return '<p>No upcoming events. Check back soon!</p>';
	const items = shown.map((e) => {
		const start = new Date(e.start);
		const when = e.allDay ? allDayFmt.format(start) : `${day.format(start)}, ${time.format(start)}`;
		return (
			'<li>' +
			`<h${headingLevel} class="event-title">${escapeHtml(e.title)}</h${headingLevel}>` +
			`<time datetime="${start.toISOString()}">${escapeHtml(when)}</time>` +
			(e.location ? `<p>${escapeHtml(e.location)}</p>` : '') +
			(e.description ? `<p>${escapeHtml(e.description)}</p>` : '') +
			'</li>'
		);
	});
	return `<ul class="events">${items.join('')}</ul>`;
}
