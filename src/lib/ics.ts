// A small ICS reader for what a team calendar needs: single and simple recurring events,
// UTC / time-zoned / all-day times, EXDATE, and RECURRENCE-ID overrides.
//
// Why not a general library: the Cloudflare free plan allows 10 ms of CPU per request, and the
// general-purpose parser we tried (node-ical) spent ~35 ms just starting up, even for 4 events.
// This version is pure string work plus the platform's own Intl time zone data, so it is cheap.
//
// Recurrence support: DAILY / WEEKLY (with BYDAY) / MONTHLY / YEARLY with INTERVAL, COUNT, UNTIL.
// Anything fancier falls back to showing just the first occurrence (and warns), never a wrong series.

export interface RawEvent {
	uid: string;
	summary?: string;
	description?: string;
	location?: string;
	start: Instant;
	end?: Instant;
	rrule?: string;
	exdates: Instant[];
	recurrenceId?: Instant;
}

interface Instant {
	allDay: boolean;
	ms: number; // the moment in time (all-day: UTC midnight of that calendar day)
	tz: string; // zone the wall-clock time was written in; used to expand recurrences
	wall: { y: number; m: number; d: number; hh: number; mi: number; ss: number };
}

export interface Occurrence {
	uid: string;
	summary?: string;
	description?: string;
	location?: string;
	start: number;
	end: number;
	allDay: boolean;
}

const DAY = 86_400_000;

// ---------- time zones ----------

const formatters = new Map<string, Intl.DateTimeFormat>();
const formatterFor = (tz: string) => {
	let f = formatters.get(tz);
	if (!f) {
		f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
		formatters.set(tz, f);
	}
	return f;
};

// Building the first Intl time-zone formatter costs ~20 ms of one-time setup, which would blow the
// Cloudflare free plan's 10 ms CPU budget on a cold start. The common US zones follow one simple rule
// (DST from the 2nd Sunday of March to the 1st Sunday of November, since 2007), so compute them directly
// and keep Intl as the fallback for everything else. test/ics-zones.test.ts checks this against Intl.
const HOUR = 3_600_000;
const US_ZONES: Record<string, { std: number; dst: boolean }> = {
	'America/New_York': { std: -5, dst: true },
	'America/Detroit': { std: -5, dst: true },
	'US/Eastern': { std: -5, dst: true },
	'America/Chicago': { std: -6, dst: true },
	'US/Central': { std: -6, dst: true },
	'America/Denver': { std: -7, dst: true },
	'US/Mountain': { std: -7, dst: true },
	'America/Phoenix': { std: -7, dst: false },
	'America/Los_Angeles': { std: -8, dst: true },
	'US/Pacific': { std: -8, dst: true },
};

const nthSunday = (year: number, month: number, n: number) => {
	const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
	return 1 + ((7 - firstDow) % 7) + 7 * (n - 1);
};

/** Offset for a US zone, or undefined if the zone (or year) isn't covered by the simple rule. */
export function usOffsetMs(tz: string, utcMs: number): number | undefined {
	const zone = US_ZONES[tz];
	if (!zone) return undefined;
	const year = new Date(utcMs + zone.std * HOUR).getUTCFullYear();
	if (year < 2007) return undefined;
	if (!zone.dst) return zone.std * HOUR;
	const dstStart = Date.UTC(year, 2, nthSunday(year, 2, 2), 2) - zone.std * HOUR; // 2:00 standard time
	const dstEnd = Date.UTC(year, 10, nthSunday(year, 10, 1), 2) - (zone.std + 1) * HOUR; // 2:00 daylight time
	return utcMs >= dstStart && utcMs < dstEnd ? (zone.std + 1) * HOUR : zone.std * HOUR;
}

const offsetCache = new Map<string, number>();

/** Offset of `tz` from UTC at the given moment, in ms. Cached per 15 minutes, which is the finest zone-rule granularity. */
function offsetMs(tz: string, utcMs: number): number {
	if (tz === 'UTC') return 0;
	const key = `${tz}|${Math.floor(utcMs / 900_000)}`;
	let off = offsetCache.get(key);
	if (off === undefined) {
		off = usOffsetMs(tz, utcMs) ?? computeOffsetMs(tz, utcMs);
		offsetCache.set(key, off);
	}
	return off;
}

export function computeOffsetMs(tz: string, utcMs: number): number {
	const p: Record<string, number> = {};
	for (const part of formatterFor(tz).formatToParts(new Date(utcMs))) if (part.type !== 'literal') p[part.type] = Number(part.value);
	return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(utcMs / 1000) * 1000;
}

/** The moment a wall-clock time occurs in `tz`. */
function wallToMs(w: Instant['wall'], tz: string): number {
	const guess = Date.UTC(w.y, w.m - 1, w.d, w.hh, w.mi, w.ss);
	if (tz === 'UTC') return guess;
	const first = offsetMs(tz, guess);
	const t = guess - first;
	const second = offsetMs(tz, t);
	return second === first ? t : guess - second;
}

const validZone = (tz: string): boolean => {
	if (tz in US_ZONES) return true;
	try {
		formatterFor(tz);
		return true;
	} catch {
		return false;
	}
};

// ---------- parsing ----------

const unescapeText = (s: string) => s.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

function parseInstant(value: string, params: Record<string, string>, defaultTz: () => string): Instant | undefined {
	const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value.trim());
	if (!m) return undefined;
	const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
	if (m[4] === undefined) return { allDay: true, ms: Date.UTC(y, mo - 1, d), tz: 'UTC', wall: { y, m: mo, d, hh: 0, mi: 0, ss: 0 } };
	const wall = { y, m: mo, d, hh: Number(m[4]), mi: Number(m[5]), ss: Number(m[6]) };
	const tz = m[7] ? 'UTC' : params.TZID && validZone(params.TZID) ? params.TZID : defaultTz();
	return { allDay: false, ms: wallToMs(wall, tz), tz, wall };
}

function parseParams(raw: string[]): Record<string, string> {
	const out: Record<string, string> = {};
	for (const p of raw) {
		const eq = p.indexOf('=');
		if (eq > 0) out[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
	}
	return out;
}

/** Split `NAME;PARAM=x:value` at the first colon that is not inside quotes. */
function splitLine(line: string): { name: string; params: Record<string, string>; value: string } | undefined {
	let quoted = false;
	for (let i = 0; i < line.length; i++) {
		const c = line[i];
		if (c === '"') quoted = !quoted;
		else if (c === ':' && !quoted) {
			const [name, ...rawParams] = line.slice(0, i).split(';');
			return { name: name.toUpperCase(), params: parseParams(rawParams), value: line.slice(i + 1) };
		}
	}
	return undefined;
}

export function parseEvents(body: string): RawEvent[] {
	const lines = body.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
	// Floating times (no Z, no TZID) use the calendar's declared zone. We don't touch Intl to
	// validate it unless such a time actually appears: all-UTC feeds never pay for it.
	let declaredTz = 'UTC';
	for (const line of lines) {
		const l = line.startsWith('X-WR-TIMEZONE') ? splitLine(line) : undefined;
		if (l) declaredTz = l.value.trim();
	}
	let defaultTzChecked: string | undefined;
	const defaultTz = () => (defaultTzChecked ??= validZone(declaredTz) ? declaredTz : 'UTC');

	const events: RawEvent[] = [];
	let current: Partial<RawEvent> | undefined;
	let nested = 0; // inside VALARM etc.
	for (const line of lines) {
		if (line === 'BEGIN:VEVENT') {
			current = { exdates: [] };
			nested = 0;
			continue;
		}
		if (!current) continue;
		if (line === 'END:VEVENT') {
			if (current.uid && current.start) events.push(current as RawEvent);
			current = undefined;
			continue;
		}
		if (line.startsWith('BEGIN:')) { nested++; continue; }
		if (line.startsWith('END:')) { nested--; continue; }
		if (nested > 0) continue;

		const l = splitLine(line);
		if (!l) continue;
		switch (l.name) {
			case 'UID': current.uid = l.value.trim(); break;
			case 'SUMMARY': current.summary = unescapeText(l.value); break;
			case 'DESCRIPTION': current.description = unescapeText(l.value); break;
			case 'LOCATION': current.location = unescapeText(l.value); break;
			case 'DTSTART': current.start = parseInstant(l.value, l.params, defaultTz); break;
			case 'DTEND': current.end = parseInstant(l.value, l.params, defaultTz); break;
			case 'RRULE': current.rrule = l.value.trim(); break;
			case 'RECURRENCE-ID': current.recurrenceId = parseInstant(l.value, l.params, defaultTz); break;
			case 'EXDATE':
				for (const v of l.value.split(',')) {
					const x = parseInstant(v, l.params, defaultTz);
					if (x) current.exdates!.push(x);
				}
				break;
		}
	}
	return events;
}

// ---------- recurrence ----------

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

interface Rule {
	freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
	interval: number;
	count?: number;
	until?: number;
	byday: number[]; // 0 = Sunday
	bymonth?: number;
	bymonthday?: number;
}

/** Returns undefined when the rule uses something we don't support. */
function parseRule(rrule: string, start: Instant): Rule | undefined {
	const parts: Record<string, string> = {};
	for (const kv of rrule.split(';')) {
		const eq = kv.indexOf('=');
		if (eq > 0) parts[kv.slice(0, eq).toUpperCase()] = kv.slice(eq + 1);
	}
	const freq = parts.FREQ;
	if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY' && freq !== 'YEARLY') return undefined;

	const supported = new Set(['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTH', 'BYMONTHDAY', 'WKST', 'BYHOUR', 'BYMINUTE', 'BYSECOND']);
	if (Object.keys(parts).some((k) => !supported.has(k))) return undefined;
	// Basecamp repeats the start time in BYHOUR/BYMINUTE/BYSECOND. Fine if they match, otherwise unsupported.
	if (parts.BYHOUR !== undefined && Number(parts.BYHOUR) !== start.wall.hh) return undefined;
	if (parts.BYMINUTE !== undefined && Number(parts.BYMINUTE) !== start.wall.mi) return undefined;
	if (parts.BYSECOND !== undefined && Number(parts.BYSECOND) !== start.wall.ss) return undefined;

	// A single month / day-of-month only. BYMONTH applies to yearly rules, BYMONTHDAY to monthly and yearly.
	const single = (v: string | undefined, min: number, max: number) => {
		if (v === undefined) return { ok: true as const, value: undefined };
		const n = Number(v);
		return /^\d+$/.test(v) && n >= min && n <= max ? { ok: true as const, value: n } : { ok: false as const, value: undefined };
	};
	const bymonth = single(parts.BYMONTH, 1, 12);
	const bymonthday = single(parts.BYMONTHDAY, 1, 31);
	if (!bymonth.ok || !bymonthday.ok) return undefined;
	if (bymonth.value !== undefined && freq !== 'YEARLY') return undefined;
	if (bymonthday.value !== undefined && freq !== 'MONTHLY' && freq !== 'YEARLY') return undefined;

	let byday: number[] = [];
	if (parts.BYDAY) {
		if (freq !== 'WEEKLY' && freq !== 'DAILY') return undefined; // daily + BYDAY filters to those weekdays
		for (const d of parts.BYDAY.split(',')) {
			const i = WEEKDAYS.indexOf(d.trim().toUpperCase());
			if (i < 0) return undefined; // ordinals like 1MO are not supported
			byday.push(i);
		}
		byday = [...new Set(byday)].sort((a, b) => a - b);
	}
	const until = parts.UNTIL ? parseInstant(parts.UNTIL, {}, () => 'UTC') : undefined;
	return {
		freq,
		interval: Math.max(1, Number(parts.INTERVAL) || 1),
		count: parts.COUNT ? Number(parts.COUNT) : undefined,
		until: until ? (until.allDay ? until.ms + DAY - 1 : until.ms) : undefined,
		byday,
		bymonth: bymonth.value,
		bymonthday: bymonthday.value,
	};
}

const MAX_ITERATIONS = 20_000;

/** Wall-clock start times of every occurrence up to `limitMs` (inclusive), honoring COUNT/UNTIL. */
function* occurrenceWalls(rule: Rule, start: Instant, limitMs: number): Generator<Instant['wall']> {
	const { y, m, d, hh, mi, ss } = start.wall;
	let produced = 0;
	const emit = (date: Date) => ({ y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate(), hh, mi, ss });
	const within = (w: Instant['wall']) => {
		const ms = start.allDay ? Date.UTC(w.y, w.m - 1, w.d) : wallToMs(w, start.tz);
		return ms <= limitMs && (rule.until === undefined || ms <= rule.until);
	};
	const base = Date.UTC(y, m - 1, d);

	for (let i = 0; i < MAX_ITERATIONS; i++) {
		let candidates: Date[];
		if (rule.freq === 'DAILY') {
			const c = new Date(base + i * rule.interval * DAY);
			candidates = rule.byday.length === 0 || rule.byday.includes(c.getUTCDay()) ? [c] : [];
		} else if (rule.freq === 'WEEKLY') {
			const dow = new Date(base).getUTCDay();
			const weekStart = base - ((dow + 6) % 7) * DAY + i * rule.interval * 7 * DAY; // Monday of that week
			const days = rule.byday.length ? rule.byday : [dow];
			candidates = days
				.map((wd) => new Date(weekStart + ((wd + 6) % 7) * DAY))
				.filter((c) => c.getTime() >= base)
				.sort((x, y2) => x.getTime() - y2.getTime());
		} else if (rule.freq === 'MONTHLY') {
			const day = rule.bymonthday ?? d;
			const c = new Date(Date.UTC(y, m - 1 + i * rule.interval, day));
			candidates = c.getUTCDate() === day && c.getTime() >= base ? [c] : []; // skip months without that day
		} else {
			const month = rule.bymonth ?? m;
			const day = rule.bymonthday ?? d;
			const c = new Date(Date.UTC(y + i * rule.interval, month - 1, day));
			candidates = c.getUTCMonth() === month - 1 && c.getTime() >= base ? [c] : [];
		}
		if (candidates.length === 0) continue;

		for (const c of candidates) {
			const w = emit(c);
			if (!within(w)) {
				// Candidates only move forward, so once one is out of range we are done.
				return;
			}
			yield w;
			produced++;
			if (rule.count !== undefined && produced >= rule.count) return;
		}
		// MONTHLY/YEARLY may skip invalid dates; a long run of skips is still bounded by MAX_ITERATIONS.
	}
}

const warned = new Set<string>();

/** Occurrences overlapping [from, to), expanded from recurrence rules and with overrides applied. */
export function occurrencesBetween(events: RawEvent[], from: number, to: number): Occurrence[] {
	const overrides = new Map<string, RawEvent>();
	for (const e of events) if (e.recurrenceId) overrides.set(`${e.uid}|${e.recurrenceId.ms}`, e);
	const used = new Set<string>();
	const out: Occurrence[] = [];

	const durationOf = (e: RawEvent) => (e.end ? e.end.ms - e.start.ms : e.start.allDay ? DAY : 0);
	const push = (e: RawEvent, startMs: number, endMs: number, allDay: boolean) => {
		if (startMs < to && Math.max(endMs, startMs + 1) > from) {
			out.push({ uid: e.uid, summary: e.summary, description: e.description, location: e.location, start: startMs, end: endMs, allDay });
		}
	};

	for (const e of events) {
		if (e.recurrenceId) continue; // handled via overrides
		const duration = durationOf(e);
		const rule = e.rrule ? parseRule(e.rrule, e.start) : undefined;
		if (e.rrule && !rule && !warned.has(e.uid)) {
			warned.add(e.uid);
			console.warn(`[calendar] Unsupported recurrence rule (${e.rrule}); showing the first occurrence only.`);
		}
		if (!rule) {
			push(e, e.start.ms, e.start.ms + duration, e.start.allDay);
			continue;
		}
		const excluded = new Set(e.exdates.map((x) => x.ms));
		for (const wall of occurrenceWalls(rule, e.start, to)) {
			const ms = e.start.allDay ? Date.UTC(wall.y, wall.m - 1, wall.d) : wallToMs(wall, e.start.tz);
			if (excluded.has(ms)) continue;
			const key = `${e.uid}|${ms}`;
			const override = overrides.get(key);
			if (override) {
				used.add(key);
				push(override, override.start.ms, override.start.ms + durationOf(override), override.start.allDay);
			} else {
				push(e, ms, ms + duration, e.start.allDay);
			}
		}
	}
	// Overrides whose original occurrence we never generated still deserve to show.
	for (const [key, o] of overrides) if (!used.has(key)) push(o, o.start.ms, o.start.ms + durationOf(o), o.start.allDay);
	return out;
}

