// Cross-checks the light parser against node-ical on real feeds.
// Skipped unless ORACLE_ICS points at one or more local .ics files (comma-separated):
//   ORACLE_ICS=/tmp/a.ics,/tmp/b.ics npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eventsFromICS } from '../src/lib/calendar-core.ts';
import { referenceEvents } from './reference.ts';

const files = (process.env.ORACLE_ICS ?? '').split(',').filter(Boolean);
const DAY = 86_400_000;
const norm = (e: { title: string; start: Date; end: Date; allDay: boolean; location?: string }) =>
	`${e.start.toISOString()} -> ${e.end.toISOString()} | ${e.allDay ? 'allday' : 'timed'} | ${e.title} | ${e.location ?? ''}`;

for (const file of files) {
	const body = readFileSync(file, 'utf8');
	// Several windows, so recurrences, DST changes and old/new events all get exercised.
	for (const offsetDays of [-900, -400, -100, 0, 120, 300]) {
		test(`matches node-ical: ${file.split('/').pop()} window ${offsetDays}d`, () => {
			const from = new Date(Date.UTC(2026, 11, 11) + offsetDays * DAY);
			const to = new Date(from.getTime() + 365 * DAY);
			const mine = eventsFromICS(body, { from, to }).map(norm);
			const ref = referenceEvents(body, { from, to }).map(norm);
			assert.deepEqual(mine, ref);
		});
	}
}
if (files.length === 0) test('oracle comparison (set ORACLE_ICS to run)', { skip: true }, () => {});
