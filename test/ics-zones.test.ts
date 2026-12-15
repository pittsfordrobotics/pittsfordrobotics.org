// The US zone shortcut in ics.ts must agree with the platform's Intl data, hour by hour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeOffsetMs, usOffsetMs } from '../src/lib/ics.ts';

for (const tz of ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Detroit']) {
	test(`US offset rule matches Intl for ${tz}, 2007-2045, every hour`, () => {
		let checked = 0;
		for (let t = Date.UTC(2007, 0, 2); t < Date.UTC(2045, 0, 1); t += 3_600_000) {
			const mine = usOffsetMs(tz, t);
			assert.notEqual(mine, undefined);
			if (mine !== computeOffsetMs(tz, t)) assert.fail(`${tz} differs at ${new Date(t).toISOString()}: rule ${mine}, Intl ${computeOffsetMs(tz, t)}`);
			checked++;
		}
		assert.ok(checked > 300_000);
	});
}

test('zones outside the rule fall back to Intl', () => {
	assert.equal(usOffsetMs('Europe/London', Date.UTC(2026, 6, 1)), undefined);
	assert.equal(usOffsetMs('America/New_York', Date.UTC(2005, 6, 1)), undefined); // pre-2007 rules differ
});
