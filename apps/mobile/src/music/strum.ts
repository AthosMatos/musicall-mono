/**
 * Strumming patterns: one 4/4 bar as eight eighth-notes, one character each.
 *
 *   D  down      A  accented down      U  up (the higher strings)
 *   X  muted     .  nothing: the strings go on ringing
 *
 * A song stores one pattern for all of it ("all") and optionally one per
 * section type (Song.strum, JSON). ONE_STRUM is how songs without a pattern
 * play: each chord strummed once, left to ring.
 *
 * Pure: no React or Realm.
 */
import type { SectionType } from './markup';

export type StrumStroke = 'D' | 'A' | 'U' | 'X' | '.';
export const STRUM_SLOTS = 8;
export const ONE_STRUM = 'D.......';

/** The ready-made patterns; `id` is their i18n key. */
export const STRUM_PRESETS: { id: string; pattern: string }[] = [
	{ id: 'one', pattern: ONE_STRUM },
	{ id: 'straight', pattern: 'A.D.A.D.' },
	{ id: 'pop', pattern: 'A.DU.UDU' },
	{ id: 'ballad', pattern: 'A..UD.DU' },
	{ id: 'rock', pattern: 'A.DUX.DU' },
	{ id: 'offbeat', pattern: '.U.U.U.U' },
];

export type StrumScope = 'all' | SectionType;
export type StrumMap = Partial<Record<StrumScope, string>>;

const VALID = /^[DAUX.]{8}$/;

export function isPattern(p: unknown): p is string {
	return typeof p === 'string' && VALID.test(p);
}

/** Reads Song.strum; anything malformed is ignored. */
export function parseStrum(json: string | null | undefined): StrumMap {
	if (!json) return {};
	try {
		const v: unknown = JSON.parse(json);
		if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
		return Object.fromEntries(Object.entries(v).filter(([, p]) => isPattern(p))) as StrumMap;
	} catch {
		return {};
	}
}

/** Song.strum for a map; null when nothing differs from one strum per chord. */
export function serializeStrum(map: StrumMap): string | null {
	const out: Record<string, string> = {};
	for (const key of Object.keys(map).sort()) {
		const p = map[key as StrumScope];
		if (!isPattern(p) || (key === 'all' && p === ONE_STRUM)) continue;
		out[key] = p;
	}
	return Object.keys(out).length ? JSON.stringify(out) : null;
}

/** The pattern a section plays with; null = one strum per chord. */
export function patternFor(map: StrumMap, type: SectionType): string | null {
	const p = map[type] ?? map.all ?? ONE_STRUM;
	return p === ONE_STRUM ? null : p;
}

/** Next stroke when a beat of the editor is tapped. */
export function nextStroke(c: string): StrumStroke {
	const order = '.DAUX';
	return order[(order.indexOf(c) + 1) % order.length] as StrumStroke;
}

/** The strokes under a chord lasting `beats`, starting `phase` eighths into the pattern. `at` is in beats. */
export function strokesOf(pattern: string, phase: number, beats: number): { at: number; stroke: Exclude<StrumStroke, '.'> }[] {
	const out: { at: number; stroke: Exclude<StrumStroke, '.'> }[] = [];
	for (let k = 0; k < Math.ceil(beats * 2 - 1e-9); k++) {
		const c = pattern[(phase + k) % STRUM_SLOTS] as StrumStroke;
		if (c !== '.') out.push({ at: k / 2, stroke: c });
	}
	return out;
}
