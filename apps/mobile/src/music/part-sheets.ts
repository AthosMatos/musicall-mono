/**
 * One song, several parts: every part's Sheet has the same words, sections and
 * notes, and its own chords.
 *
 * Each part keeps a whole sheet document. carryChords() is what keeps them in
 * step: given the document that was just edited (`from`) and another part's
 * (`own`), it returns `from`'s words and sections with `own`'s chords. It works
 * the same from Base to a part and from a part back to Base.
 *
 * What counts as chords (each part's own): chords on words and at line ends,
 * chord-only lines, and a header's progression. Everything else (words, line
 * breaks, headers, section types, notes, repeats) is shared.
 *
 * Pure: no React or Realm; inputs are never mutated.
 */
import { mergePlainLyrics } from './lyrics-merge';
import { type Line, type LyricLine, parseSheet, plainText, type Section, serializeSheet, type Sheet, type Word } from './markup';

const hasText = (l: Line): l is LyricLine => l.kind === 'lyric' && l.words.some((w) => w.text);
const blank = (): Line => ({ kind: 'blank' });

/** A line that is only chords: a progression line, or chord marks with no words. */
const isChordLine = (l: Line): boolean => l.kind === 'progression' || (l.kind === 'lyric' && !l.words.some((w) => w.text || w.notes.length));

/** The lyrics, sections and notes without any chords. */
export function stripChords(sheet: Sheet): Sheet {
	const sections: Section[] = [];
	for (const sec of foldChordBlocks(sheet).sections) {
		const lines: Line[] = [];
		for (const l of sec.lines) {
			if (isChordLine(l)) continue;
			if (l.kind === 'lyric') {
				const words = l.words.filter((w) => w.text || w.notes.length).map((w): Word => ({ text: w.text, chords: [], notes: w.notes.map((n) => ({ ...n })) }));
				lines.push({ kind: 'lyric', words });
			} else if (lines.length === 0 || lines[lines.length - 1].kind !== 'blank') lines.push(blank());
		}
		sections.push({ ...sec, prog: [], lines });
	}
	return { ...sheet, sections };
}

/**
 * Untagged blocks made only of chord lines belong to the part that wrote them, not to the shared
 * structure: they are folded into the section above, so the sections of two parts can be compared.
 */
function foldChordBlocks(sheet: Sheet): Sheet {
	const sections: Section[] = [];
	for (const sec of sheet.sections) {
		const prev = sections[sections.length - 1];
		const chordsOnly = sec.headerless && !sec.prog.length && !sec.notes.length && sec.repeat <= 1 && sec.lines.every((l) => l.kind === 'blank' || isChordLine(l));
		if (prev && chordsOnly && prev.type === sec.type) {
			const lines = [...prev.lines];
			if (lines.length && lines[lines.length - 1].kind !== 'blank') lines.push(blank());
			sections[sections.length - 1] = { ...prev, lines: [...lines, ...sec.lines] };
		} else sections.push(sec);
	}
	return { ...sheet, sections };
}

/** Order-preserving best matching of own sections to the edited document's; unmatched = -1. */
function matchSections(own: Section[], from: Section[], shared: (s: number, t: number) => number): number[] {
	const score = (s: number, t: number) => {
		const a = own[s];
		const b = from[t];
		const lines = shared(s, t);
		const same = !a.headerless && !b.headerless && (a.label ?? '').toLowerCase() === (b.label ?? '').toLowerCase();
		if (!lines && !same && !(a.type === b.type && a.headerless === b.headerless)) return 0;
		return lines * 4 + (same ? 2 : 0) + (a.type === b.type ? 1 : 0);
	};
	const m = own.length;
	const n = from.length;
	const w = n + 1;
	const f = new Float64Array((m + 1) * w);
	for (let i = m - 1; i >= 0; i--)
		for (let j = n - 1; j >= 0; j--) {
			const sc = score(i, j);
			f[i * w + j] = Math.max(f[(i + 1) * w + j], f[i * w + j + 1], sc ? sc + f[(i + 1) * w + j + 1] : 0);
		}
	const out = new Array<number>(m).fill(-1);
	let i = 0;
	let j = 0;
	while (i < m && j < n) {
		const sc = score(i, j);
		if (sc && f[i * w + j] === sc + f[(i + 1) * w + j + 1]) out[i++] = j++;
		else if (f[i * w + j] === f[(i + 1) * w + j]) i++;
		else j++;
	}
	return out;
}

/** `from`'s words and sections with `own`'s chords. */
export function carryChords(from: Sheet, own: Sheet): Sheet {
	const target = stripChords(from);
	const mine = foldChordBlocks(own);

	// Lyric lines: the word-level merge moves the chords; afterwards both documents have the same
	// lyric lines in the same order.
	const merged = mergePlainLyrics(mine, plainText(target));
	const mergedLines = merged.sections.flatMap((s) => s.lines.filter(hasText));

	// Which own line each merged line came from tells which sections correspond, and where the
	// chord-only lines go. Lines are matched by position: k-th lyric line of the target.
	const targetPos: { section: number; line: number }[] = [];
	target.sections.forEach((s, si) => s.lines.forEach((l, li) => hasText(l) && targetPos.push({ section: si, line: li })));
	// Chord-only lines of `merged` sit after a given number of lyric lines.
	let count = 0;
	const extras: { section: number; after: number; first: boolean; lines: Line[] }[] = [];
	const lineSection: number[] = [];
	merged.sections.forEach((s, si) => {
		const start = count;
		let run: Line[] = [];
		let gap = false;
		const flush = () => {
			if (run.length) extras.push({ section: si, after: count, first: count === start, lines: run });
			run = [];
			gap = false;
		};
		s.lines.forEach((l) => {
			if (hasText(l)) {
				flush();
				lineSection.push(si);
				count++;
			} else if (isChordLine(l)) {
				if (gap && run.length) run.push(blank());
				run.push(l);
				gap = false;
			} else gap = true;
		});
		flush();
	});

	const sharedCount = new Map<string, number>();
	lineSection.forEach((s, k) => {
		const t = targetPos[k]?.section;
		if (t !== undefined) sharedCount.set(`${s}:${t}`, (sharedCount.get(`${s}:${t}`) ?? 0) + 1);
	});
	const match = matchSections(merged.sections, target.sections, (s, t) => sharedCount.get(`${s}:${t}`) ?? 0);

	// Chord-only lines to insert, per target section: before line index → lines.
	const inserts = new Map<number, Map<number, Line[]>>();
	const insert = (section: number, before: number, lines: Line[]) => {
		const bySection = inserts.get(section) ?? new Map<number, Line[]>();
		bySection.set(before, [...(bySection.get(before) ?? []), ...lines]);
		inserts.set(section, bySection);
	};
	for (const x of extras) {
		const prev = x.first ? undefined : targetPos[x.after - 1];
		const next = targetPos[x.after];
		if (prev) insert(prev.section, prev.line + 1, x.lines);
		else if (match[x.section] >= 0) {
			// Opens its section: before that section's first line of lyrics.
			const t = match[x.section];
			insert(t, next && next.section === t ? next.line : 0, x.lines);
		} else if (next && lineSection[x.after] === x.section) insert(next.section, next.line, x.lines);
		// Otherwise its section is gone, and the chords go with it.
	}

	const progOf = new Map<number, Section>();
	match.forEach((t, s) => t >= 0 && progOf.set(t, merged.sections[s]));

	let k = 0;
	const sections = target.sections.map((sec, si): Section => {
		const at = inserts.get(si);
		const lines: Line[] = [];
		sec.lines.forEach((l, li) => {
			lines.push(...(at?.get(li) ?? []));
			lines.push(hasText(l) ? withChords(l, mergedLines[k++]) : l);
		});
		lines.push(...(at?.get(sec.lines.length) ?? []));
		return { ...sec, prog: progOf.get(si)?.prog ?? [], lines };
	});
	return { ...from, sections };
}

/** The shared line's words and notes, with the chords the same words have in `chords`. */
function withChords(shared: LyricLine, chords: LyricLine | undefined): LyricLine {
	if (!chords) return shared;
	const words: Word[] = [];
	const text = shared.words.filter((w) => w.text);
	let i = 0;
	for (const w of chords.words) {
		if (!w.text) {
			if (w.chords.length) words.push({ text: '', chords: w.chords.map((c) => ({ ...c })), notes: [] });
			continue;
		}
		const s = text[i++];
		if (s) words.push({ text: s.text, chords: w.chords.map((c) => ({ ...c })), notes: s.notes });
	}
	for (; i < text.length; i++) words.push(text[i]);
	return { kind: 'lyric', words, src: chords.src };
}

/** True when two documents share the same words, sections and notes (only chords may differ). */
export function sameLyrics(a: string, b: string): boolean {
	return serializeSheet(stripChords(parseSheet(a)), { canonical: true }).trim() === serializeSheet(stripChords(parseSheet(b)), { canonical: true }).trim();
}

/** carryChords on markup text. */
export function carryChordsText(from: string, own: string): string {
	return serializeSheet(carryChords(parseSheet(from), parseSheet(own)));
}

/** A new part's document with no chords: the lyrics as they are. */
export function lyricsOnly(text: string): string {
	return serializeSheet(stripChords(parseSheet(text)));
}
