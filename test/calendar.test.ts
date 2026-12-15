import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventsFromICS } from '../src/lib/calendar-core.ts';

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//test//EN
X-WR-TIMEZONE:America/New_York
BEGIN:VEVENT
UID:one@test
DTSTAMP:20261201T000000Z
DTSTART:20261215T230000Z
DTEND:20261216T000000Z
SUMMARY:Kickoff
URL:https://3.basecamp.com/private/login-required
DESCRIPTION:Come watch
END:VEVENT
BEGIN:VEVENT
UID:allday@test
DTSTAMP:20261201T000000Z
DTSTART;VALUE=DATE:20261220
DTEND;VALUE=DATE:20261221
SUMMARY:Competition
END:VEVENT
BEGIN:VEVENT
UID:weekly@test
DTSTAMP:20261201T000000Z
DTSTART;TZID=America/New_York:20261207T180000
DTEND;TZID=America/New_York:20261207T200000
RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270105T045959Z;BYHOUR=18;BYMINUTE=0;BYSECOND=0
SUMMARY:Open House
END:VEVENT
BEGIN:VEVENT
UID:bc-only@test
DTSTAMP:20261201T000000Z
DTSTART:20261216T230000Z
DTEND:20261217T000000Z
SUMMARY:Link Only
DESCRIPTION:https://3.basecamp.com/1/buckets/2/schedule_entries/3
END:VEVENT
BEGIN:VEVENT
UID:bc-notes@test
DTSTAMP:20261201T000000Z
DTSTART:20261217T230000Z
DTEND:20261218T000000Z
SUMMARY:Link And Notes
DESCRIPTION:https://3.basecamp.com/1/buckets/2/schedule_entries/4\\n\\nBring a snack\\n\\n[Attachment-1.png]\\n[656172-flyer.pdf]
END:VEVENT
BEGIN:VEVENT
UID:old@test
DTSTAMP:20230101T000000Z
DTSTART:20230410T150000Z
DTEND:20230410T160000Z
SUMMARY:Ancient
END:VEVENT
END:VCALENDAR`;

const from = new Date('2026-12-10T00:00:00Z');
const events = eventsFromICS(ICS, { from, to: new Date('2027-02-01T00:00:00Z') });

test('drops past events and sorts by start', () => {
	assert.ok(!events.some((e) => e.title === 'Ancient'));
	const times = events.map((e) => e.start.getTime());
	assert.deepEqual(times, [...times].sort((a, b) => a - b));
});

test('expands weekly recurrence, including Basecamp BYHOUR parts', () => {
	const weekly = events.filter((e) => e.title === 'Open House');
	assert.equal(weekly.length, 4); // Dec 14, 21, 28, Jan 4
	// 6pm Eastern is 23:00Z in winter
	assert.ok(weekly.every((e) => e.start.getUTCHours() === 23));
});

test('flags all-day events', () => {
	assert.equal(events.find((e) => e.title === 'Competition')?.allDay, true);
	assert.equal(events.find((e) => e.title === 'Kickoff')?.allDay, false);
});

test('never exposes the source URL', () => {
	assert.ok(!JSON.stringify(events).includes('basecamp'));
});

test('strips Basecamp links and attachment markers from descriptions', () => {
	assert.equal(events.find((e) => e.title === 'Link Only')?.description, undefined);
	assert.equal(events.find((e) => e.title === 'Link And Notes')?.description, 'Bring a snack');
	assert.ok(!JSON.stringify(events).toLowerCase().includes('attachment'));
	assert.ok(!JSON.stringify(events).includes('flyer.pdf'));
});

test('all-day events are pinned to UTC midnight of their calendar day', () => {
	const day = events.find((e) => e.title === 'Competition');
	assert.equal(day?.start.toISOString(), '2026-12-20T00:00:00.000Z');
});
