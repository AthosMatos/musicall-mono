/**
 * Lyrics-only editing on top of the sheet markup (music/markup.ts).
 *
 * The "Letra" editor shows plainText(sheet) — only the words — and gives back new plain text.
 * mergePlainLyrics() writes those words back into the sheet and keeps everything else: section
 * headers, progression lines, notes, repeats and the chords on the words.
 *
 * Lines:
 * - Old lyric lines (plainLines) are aligned with the new text lines by an LCS on the line text
 *   (words joined by one space). Matched lines are kept as they are (same object, same `src`, so
 *   they serialize byte-identically).
 * - Unmatched runs between two anchors are paired in order as "edited" lines (when the run sizes
 *   differ, the order-preserving pairing with the most words in common wins; ties go positional).
 * - Extra new lines are new lyric lines without chords, placed right after the previous aligned
 *   line of their block (or before the next one when they open its block). Old lines without a
 *   partner are removed from their section; a headerless block left empty disappears.
 * - Blank lines only matter as block breaks: a new break inside a block adds a blank line to that
 *   section; whole new blocks go at the end of the previous block's section. Blank lines never
 *   create or delete sections, so removing a break between two blocks has no effect.
 *
 * Words of an edited line:
 * - Word-level LCS (case and edge punctuation ignored) against the old line's words. Matched words
 *   keep their chords and notes (`at` clamped to the new length).
 * - A run of removed words replaced by the same number of new words: each new word takes the
 *   chords of the word it replaces (same `at`, clamped). Otherwise the chords of removed words move
 *   to the next new/surviving word (`at` 0), or to chord-only words at the end of the line.
 * - Chord-only words stay before the word they preceded; end-of-line ones stay at the end.
 * - Notes of removed words are dropped.
 *
 * Pure: no React, Realm or i18n; the input sheet is never mutated.
 */

import { cleanText, plainLines, type ChordMark, type Line, type LyricLine, type Section, type Sheet, type Word } from './markup';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Index pairs [i, j] of a longest common subsequence of `a` and `b`, in increasing order. */
function lcsPairs(a: string[], b: string[]): [number, number][] {
	const m = a.length;
	const n = b.length;
	const w = n + 1;
	// suffix table: L[i][j] = LCS length of a[i..] and b[j..]
	const L = new Uint32Array((m + 1) * w);
	for (let i = m - 1; i >= 0; i--)
		for (let j = n - 1; j >= 0; j--) L[i * w + j] = a[i] === b[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
	const out: [number, number][] = [];
	let i = 0;
	let j = 0;
	while (i < m && j < n) {
		if (a[i] === b[j]) {
			out.push([i, j]);
			i++;
			j++;
		} else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) i++;
		else j++;
	}
	return out;
}

/**
 * Order-preserving pairing of `m` old items with `n` new items: exactly min(m, n) pairs, the
 * highest total `sim`, ties resolved toward pairing early (plain positional pairing).
 */
function orderedPairs(m: number, n: number, sim: (i: number, j: number) => number): [number, number][] {
	const out: [number, number][] = [];
	if (m === n) {
		for (let k = 0; k < m; k++) out.push([k, k]);
		return out;
	}
	// Pick which items of the longer side get a partner.
	const swap = m < n;
	const M = swap ? n : m;
	const N = swap ? m : n;
	const s = (a: number, b: number) => (swap ? sim(b, a) : sim(a, b));
	const W = N + 1;
	// f[a][b]: best score pairing every short[b..] with some long[a..]
	const f = new Float64Array((M + 1) * W);
	for (let a = M; a >= 0; a--)
		for (let b = N; b >= 0; b--) {
			if (b === N) f[a * W + b] = 0;
			else if (M - a < N - b) f[a * W + b] = -Infinity;
			else f[a * W + b] = Math.max(s(a, b) + f[(a + 1) * W + b + 1], f[(a + 1) * W + b]);
		}
	let a = 0;
	let b = 0;
	while (b < N) {
		if (s(a, b) + f[(a + 1) * W + b + 1] >= f[(a + 1) * W + b]) {
			out.push(swap ? [b, a] : [a, b]);
			b++;
		}
		a++;
	}
	return out;
}

const EDGE_PUNCT = /^[.,;:!?¡¿'"`()[\]{}«»<>*_~\-]+|[.,;:!?¡¿'"`()[\]{}«»<>*_~\-]+$/g;

/** Word comparison key: case-insensitive, edge punctuation ignored ("Amor," ~ "amor"). */
function wordKey(w: string): string {
	const l = w.toLowerCase();
	return l.replace(EDGE_PUNCT, '') || l;
}

function clamp(at: number, len: number): number {
	if (len === 0 || !Number.isFinite(at)) return 0;
	return Math.max(0, Math.min(len - 1, Math.floor(at)));
}

/** Stable sort by `at`. */
function sortByAt<T extends { at: number }>(arr: T[]): T[] {
	for (let i = 1; i < arr.length; i++) {
		const x = arr[i];
		let j = i - 1;
		while (j >= 0 && arr[j].at > x.at) {
			arr[j + 1] = arr[j];
			j--;
		}
		arr[j + 1] = x;
	}
	return arr;
}

function cloneWord(w: Word): Word {
	return { text: w.text, chords: w.chords.map((c) => ({ ...c })), notes: w.notes.map((n) => ({ ...n })) };
}

function textWord(text: string): Word {
	return { text, chords: [], notes: [] };
}

function chordWord(chord: string): Word {
	return { text: '', chords: [{ at: 0, chord }], notes: [] };
}

function lyricLine(tokens: string[]): LyricLine {
	return { kind: 'lyric', words: tokens.map(textWord) };
}

function tokenize(line: string): string[] {
	return line.split(/\s+/).filter(Boolean);
}

// ─── Edited line ─────────────────────────────────────────────────────────────

/** The old line's words rewritten to `tokens`, chords and chord-only words carried over. */
export function mergeLineWords(old: LyricLine, tokens: string[]): LyricLine {
	// Old text words, and the chord-only words that sit right before each of them.
	const oldText: Word[] = [];
	const leaders: Word[][] = [];
	let lead: Word[] = [];
	for (const w of old.words) {
		if (w.text) {
			oldText.push(w);
			leaders.push(lead);
			lead = [];
		} else lead.push(w);
	}
	const endLeaders = lead;
	const pairs = lcsPairs(oldText.map((w) => wordKey(w.text)), tokens.map(wordKey));

	const out: Word[] = [];
	// Chords of removed words waiting for the next word (placed at its first letter).
	let pending: string[] = [];
	const emit = (w: Word) => {
		if (pending.length) {
			if (w.text) w.chords = sortByAt([...pending.map((chord): ChordMark => ({ at: 0, chord })), ...w.chords]);
			else out.push(...pending.map(chordWord));
			pending = [];
		}
		out.push(w);
	};
	const emitLeaders = (i: number) => leaders[i].forEach((w) => emit(cloneWord(w)));

	let oi = 0;
	let nj = 0;
	const segments: [number, number][] = [...pairs, [oldText.length, tokens.length]];
	for (const [ma, mb] of segments) {
		const dels: number[] = [];
		for (let d = oi; d < ma; d++) dels.push(d);
		const ins = tokens.slice(nj, mb);
		if (dels.length && dels.length === ins.length) {
			// Word-for-word replacement: each new word takes the old word's chords.
			dels.forEach((d, k) => {
				emitLeaders(d);
				const text = ins[k];
				emit({ text, chords: oldText[d].chords.map((c) => ({ at: clamp(c.at, text.length), chord: c.chord })), notes: [] });
			});
		} else if (!ins.length) {
			for (const d of dels) {
				emitLeaders(d);
				pending.push(...oldText[d].chords.map((c) => c.chord));
			}
		} else {
			const words = ins.map(textWord);
			dels.forEach((d, k) => {
				emitLeaders(d);
				const target = words[Math.floor((k * words.length) / dels.length)];
				target.chords.push(...oldText[d].chords.map((c) => ({ at: 0, chord: c.chord })));
			});
			words.forEach(emit);
		}
		if (ma < oldText.length) {
			emitLeaders(ma);
			const text = tokens[mb];
			const ow = oldText[ma];
			emit({
				text,
				chords: ow.chords.map((c) => ({ at: clamp(c.at, text.length), chord: c.chord })),
				notes: ow.notes.map((x) => ({ at: clamp(x.at, text.length), text: x.text })),
			});
		}
		oi = ma + 1;
		nj = mb + 1;
	}
	endLeaders.forEach((w) => emit(cloneWord(w)));
	out.push(...pending.map(chordWord));
	return { kind: 'lyric', words: out };
}

// ─── Sheet merge ─────────────────────────────────────────────────────────────

interface OldLyric {
	section: number;
	line: number;
	key: string;
	/** Plain-text block (blocks are separated by blank lines in plainLines). */
	block: number;
}

interface NewLyric {
	tokens: string[];
	key: string;
	/** A blank line separates it from the previous non-blank line. */
	brk: boolean;
}

interface SectionPlan {
	/** Original line index → replacement (null = removed). */
	replace: Map<number, Line | null>;
	/** Lines inserted before an original line index (lines.length = at the end). */
	inserts: Map<number, Line[]>;
}

/** True when the section holds nothing but blank lines. */
function isEmptySection(sec: Section): boolean {
	return !sec.prog.length && !sec.notes.length && sec.repeat <= 1 && sec.lines.every((l) => l.kind === 'blank');
}

/**
 * A new sheet whose lyric words follow `text` (plain lyrics, one line per row, blank rows between
 * blocks) while headers, progression lines, notes, repeats and chords are kept. Unchanged lines
 * keep their source text; `text === plainText(sheet)` returns `sheet` itself.
 */
export function mergePlainLyrics(sheet: Sheet, text: string): Sheet {
	// Old lyric lines with their block.
	const olds: OldLyric[] = [];
	let block = 0;
	for (const pl of plainLines(sheet)) {
		if (pl.kind === 'blank') block++;
		else olds.push({ section: pl.section, line: pl.line as number, key: pl.text, block });
	}

	// New non-blank lines; leading/trailing and repeated blank lines collapse into breaks.
	const news: NewLyric[] = [];
	let sawBlank = false;
	for (const raw of cleanText(text).split('\n')) {
		const tokens = tokenize(raw);
		if (!tokens.length) {
			sawBlank = true;
			continue;
		}
		news.push({ tokens, key: tokens.join(' '), brk: sawBlank && news.length > 0 });
		sawBlank = false;
	}

	// Align lines: LCS anchors, then the runs between them paired in order.
	const m = olds.length;
	const n = news.length;
	const newToOld: number[] = new Array<number>(n).fill(-1);
	const edited: boolean[] = new Array<boolean>(n).fill(false);
	const oldUsed: boolean[] = new Array<boolean>(m).fill(false);
	// Line similarity: words in common (loose match), exact matches only as a tie-breaker.
	const oldWords = olds.map((o) => o.key.split(' '));
	const sim = (i: number, j: number) =>
		lcsPairs(oldWords[i].map(wordKey), news[j].tokens.map(wordKey)).length + lcsPairs(oldWords[i], news[j].tokens).length / 1000;
	const anchors: [number, number][] = [...lcsPairs(olds.map((o) => o.key), news.map((x) => x.key)), [m, n]];
	anchors.forEach(([ai, aj], k) => {
		const pi = k > 0 ? anchors[k - 1][0] + 1 : 0;
		const pj = k > 0 ? anchors[k - 1][1] + 1 : 0;
		for (const [i, j] of orderedPairs(ai - pi, aj - pj, (i, j) => sim(pi + i, pj + j))) {
			newToOld[pj + j] = pi + i;
			oldUsed[pi + i] = true;
			edited[pj + j] = true;
		}
		if (ai < m) {
			newToOld[aj] = ai;
			oldUsed[ai] = true;
		}
	});

	const plans = new Map<number, SectionPlan>();
	const plan = (s: number): SectionPlan => {
		let p = plans.get(s);
		if (!p) {
			p = { replace: new Map(), inserts: new Map() };
			plans.set(s, p);
		}
		return p;
	};
	const insert = (s: number, before: number, lines: Line[]) => {
		if (!lines.length) return;
		const p = plan(s);
		const list = p.inserts.get(before) ?? [];
		list.push(...lines);
		p.inserts.set(before, list);
	};
	/** Index right after the section's last non-blank line (new blocks go there). */
	const endOfContent = (s: number) => {
		const lines = sheet.sections[s].lines;
		let k = lines.length;
		while (k > 0 && lines[k - 1].kind === 'blank') k--;
		return k;
	};
	/** New lines [from, to) as sheet lines, with a blank line at each break (the first included if `leadBreak`). */
	const build = (from: number, to: number, leadBreak: boolean): Line[] => {
		const lines: Line[] = [];
		for (let k = from; k < to; k++) {
			if (news[k].brk && (k > from || leadBreak)) lines.push({ kind: 'blank' });
			lines.push(lyricLine(news[k].tokens));
		}
		return lines;
	};

	// Edited and removed old lines.
	news.forEach((x, j) => {
		if (!edited[j]) return;
		const o = olds[newToOld[j]];
		const line = sheet.sections[o.section].lines[o.line] as LyricLine;
		plan(o.section).replace.set(o.line, mergeLineWords(line, x.tokens));
	});
	olds.forEach((o, i) => {
		if (!oldUsed[i]) plan(o.section).replace.set(o.line, null);
	});

	// New lines and breaks, gap by gap between aligned lines.
	const located: number[] = [];
	newToOld.forEach((o, j) => o >= 0 && located.push(j));
	const newSections: Section[] = [];
	for (let g = 0; g <= located.length; g++) {
		const p = g > 0 ? located[g - 1] : -1;
		const q = g < located.length ? located[g] : n;
		const A = p >= 0 ? olds[newToOld[p]] : null;
		const B = q < n ? olds[newToOld[q]] : null;
		const breaks: number[] = [];
		for (let k = Math.max(p + 1, 1); k <= Math.min(q, n - 1); k++) if (news[k].brk) breaks.push(k);
		if (A && B) {
			if (A.block === B.block || !breaks.length) {
				// Same block (or the user removed the break): everything continues A's block.
				const lines = build(p + 1, q, true);
				if (A.block === B.block && news[q].brk) lines.push({ kind: 'blank' });
				insert(A.section, A.line + 1, lines);
			} else {
				const first = breaks[0];
				const last = breaks[breaks.length - 1];
				insert(A.section, A.line + 1, build(p + 1, first, false));
				insert(A.section, endOfContent(A.section), build(first, last, true));
				insert(B.section, B.line, build(last, q, false));
			}
		} else if (A) {
			const first = breaks.length ? breaks[0] : n;
			insert(A.section, A.line + 1, build(p + 1, first, false));
			insert(A.section, endOfContent(A.section), build(first, n, true));
		} else if (B) {
			const lines = build(0, q, false);
			if (q > 0 && news[q].brk) lines.push({ kind: 'blank' });
			insert(B.section, B.line, lines);
		} else if (n > 0) {
			// No lyrics to align with: before the first line of the first section.
			const lines = build(0, n, false);
			if (sheet.sections.length) insert(0, 0, lines);
			else newSections.push({ type: 'other', label: null, prog: [], notes: [], repeat: 1, lines, headerless: true });
		}
	}

	if (!plans.size && !newSections.length) return sheet;

	let sections: Section[] = [];
	sheet.sections.forEach((sec, s) => {
		const p = plans.get(s);
		if (!p) {
			sections.push(sec);
			return;
		}
		const lines: Line[] = [];
		for (let i = 0; i <= sec.lines.length; i++) {
			lines.push(...(p.inserts.get(i) ?? []));
			if (i === sec.lines.length) break;
			const r = p.replace.has(i) ? p.replace.get(i) : sec.lines[i];
			if (r) lines.push(r);
		}
		const next: Section = { ...sec, lines };
		// A headerless block whose lyrics were all removed goes away.
		if (!(next.headerless && isEmptySection(next))) sections.push(next);
	});
	sections.push(...newSections);

	// No blank lines at the very start or end of the document.
	const head = sections[0];
	if (head && head.headerless && head.lines[0]?.kind === 'blank') {
		const lines = head.lines.slice();
		while (lines[0]?.kind === 'blank') lines.shift();
		sections = [{ ...head, lines }, ...sections.slice(1)];
	}
	const tail = sections[sections.length - 1];
	if (tail && tail.lines[tail.lines.length - 1]?.kind === 'blank') {
		const lines = tail.lines.slice();
		while (lines[lines.length - 1]?.kind === 'blank') lines.pop();
		sections = [...sections.slice(0, -1), { ...tail, lines }];
	}
	return { ...sheet, sections };
}
