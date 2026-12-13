/**
 * Song sheet markup ("Letras de palco"): parse, edit and serialize.
 *
 * A song is ONE plain-text document:
 *
 *   [Intro][[A5 D5 E5 (x3) ; A5 D5 E5 A5]]   section header with a progression (`;` = variation lines)
 *
 *   [Refrão][[C-G-Am-F]]((dedilhado))         header progression + header note
 *   [[C]]Canta comi[[G]]go ((pausa))          lyric line: chords sit on the letter after them
 *   [[Em]] [[C]] [[G]]                        boxed progression line
 *
 * A blank line ends the current block but not the section type: the next lines form a new
 * headerless block of the same type. Plain lyrics with only `[Section]` lines parse fine.
 *
 * Round trip: every parsed line keeps its source in `src` and is written back verbatim while its
 * parsed content is unchanged, so `serializeSheet(parseSheet(t)) === t` for any `t` that is already
 * clean (see cleanText) and has no trailing spaces or leading/trailing blank lines. Lines touched by
 * an edit (and everything, with `{ canonical: true }`) are written in canonical form.
 *
 * All edit functions are pure: they return a new Sheet and never mutate their input. An invalid
 * reference returns the input sheet unchanged.
 */

// ─── Model ───────────────────────────────────────────────────────────────────

export type SectionType = 'intro' | 'pre' | 'chorus' | 'verse' | 'bridge' | 'solo' | 'outro' | 'other';

export const SECTION_TYPES: readonly SectionType[] = ['intro', 'pre', 'chorus', 'verse', 'bridge', 'solo', 'outro', 'other'];

/** A chord placed on a word; `at` is the UTF-16 index of the letter it sits on (0 for an empty word). */
export interface ChordMark {
	at: number;
	chord: string;
}

/** An italic observation `((...))` placed on a word, same anchoring as chords. */
export interface NoteMark {
	at: number;
	text: string;
}

/** A lyric word. `text` is '' for a standalone chord/note (`word [[G]] word`). */
export interface Word {
	text: string;
	chords: ChordMark[];
	notes: NoteMark[];
}

export interface LyricLine {
	kind: 'lyric';
	words: Word[];
	/** Source line, written back verbatim while it still parses to the same words. */
	src?: string;
}

export interface ProgressionLine {
	kind: 'progression';
	/** Variation lines of tokens: chord names, `*G` single notes, `(x3)` repeats. */
	prog: string[][];
	src?: string;
}

export interface BlankLine {
	kind: 'blank';
}

export type Line = LyricLine | ProgressionLine | BlankLine;

export interface Section {
	type: SectionType;
	/** Header text without brackets, as the user wrote it. Null for a headerless block. */
	label: string | null;
	/** Header progression (same token rules as ProgressionLine.prog). */
	prog: string[][];
	/** Header `((...))` notes. Show them with joinNotes(). */
	notes: string[];
	/** Whole-section repeat from a header `((x2))`, `(x2)`, `x2` or `2x` token. 1 = no repeat. */
	repeat: number;
	lines: Line[];
	/** A block that follows a blank line without its own `[Header]`; it keeps the previous block's type. */
	headerless: boolean;
	/** Source header line, written back verbatim while label/prog/notes/repeat still match it. */
	src?: string;
}

export interface Sheet {
	sections: Section[];
}

export interface LineRef {
	section: number;
	line: number;
}

export interface WordRef extends LineRef {
	word: number;
	/** UTF-16 index inside the word. Default 0. */
	at?: number;
}

// ─── Section types ───────────────────────────────────────────────────────────

const TYPE_KEYS: [SectionType, string[]][] = [
	['intro', ['intro']],
	['pre', ['pre', 'pré']],
	['chorus', ['chorus', 'refr']],
	['verse', ['verse', 'verso']],
	['bridge', ['bridge', 'ponte']],
	['solo', ['solo']],
	['outro', ['outro', 'final']],
];

const TYPE_LABELS: Record<SectionType, string> = {
	intro: 'Intro',
	pre: 'Pré-refrão',
	chorus: 'Refrão',
	verse: 'Verso',
	bridge: 'Ponte',
	solo: 'Solo',
	outro: 'Final',
	other: 'Seção',
};

/** PT-BR display name for a section type (also the default header label). */
export function sectionTypeLabel(type: SectionType): string {
	return TYPE_LABELS[type] ?? TYPE_LABELS.other;
}

const LETTER = /[a-z0-9\u00c0-\u024f]/;

/**
 * Section type from a header label, case-insensitive, first match in order:
 * intro; pre/pré; chorus/refr; verse/verso; bridge/ponte; solo; outro/final; else other.
 * Keywords must start a word, so "Pré-refrão" is pre (not chorus) and "Interpretação" is not pre.
 */
export function detectSectionType(label: string): SectionType {
	const l = nfc(label).toLowerCase();
	for (const [type, keys] of TYPE_KEYS) {
		for (const key of keys) {
			let i = l.indexOf(key);
			while (i >= 0) {
				if (i === 0 || !LETTER.test(l[i - 1])) return type;
				i = l.indexOf(key, i + 1);
			}
		}
	}
	return 'other';
}

/** Header notes joined for display. */
export function joinNotes(notes: string[]): string {
	return notes.join(' · ');
}

// ─── Cleanup ─────────────────────────────────────────────────────────────────

function nfc(s: string): string {
	try {
		return s.normalize('NFC');
	} catch {
		return s;
	}
}

const LINE_BREAKS = /\r\n?|[\u2028\u2029]/g;
const ZERO_WIDTH = /[\u200b-\u200d\u2060\ufeff\u00ad]/g;
const ODD_SPACES = /[\t\v\f\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g;
const SINGLE_QUOTES = /[\u2018\u2019\u201a\u201b]/g;
const DOUBLE_QUOTES = /[\u201c\u201d\u201e\u201f]/g;
const DASHES = /[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/g;

/**
 * Normalizes pasted text: NFC, \n line breaks, no zero-width chars or soft hyphens, odd spaces and
 * tabs → space, curly quotes → straight, … → "...", dashes → "-". Letters (incl. Portuguese) are kept.
 */
export function cleanText(text: string): string {
	return nfc(text)
		.replace(LINE_BREAKS, '\n')
		.replace(ZERO_WIDTH, '')
		.replace(ODD_SPACES, ' ')
		.replace(SINGLE_QUOTES, "'")
		.replace(DOUBLE_QUOTES, '"')
		.replace(/\u2026/g, '...')
		.replace(DASHES, '-');
}

// ─── Progressions ────────────────────────────────────────────────────────────

const PAREN_REPEAT_G = /\(\s*(?:[x×]\s*(\d+)|(\d+)\s*[x×])\s*\)/gi;
const BARE_REPEAT = /^(?:[x×](\d+)|(\d+)[x×])$/i;
const REPEAT_TOKEN = /^\(x(\d+)\)$/;
const PROG_SPLIT = /\s*[-,|]\s*|\s+/;

function count(a: string | undefined, b: string | undefined): number {
	return parseInt(a ?? b ?? '1', 10);
}

/** True for a `(x3)` repeat token. */
export function isRepeatToken(token: string): boolean {
	return REPEAT_TOKEN.test(token);
}

/** The N of a `(xN)` token, or 0 when it is not one. */
export function repeatCount(token: string): number {
	const m = REPEAT_TOKEN.exec(token);
	return m ? parseInt(m[1], 10) : 0;
}

/** True for a `*G` single-note token (not a chord). */
export function isSingleNoteToken(token: string): boolean {
	return token.charAt(0) === '*';
}

/**
 * Parses progression text (`A5 D5 E5 (x3) ; A5-D5-E5-A5`, `[[...]]` brackets allowed) into variation
 * lines of tokens. Repeats are normalized to `(x3)`; `x3`, `(x 3)`, `(X3)`, `(×3)` and `3x` are accepted.
 */
export function parseProg(text: string): string[][] {
	const s = text
		.replace(/\(\([^()]*\)\)/g, ' ')
		.replace(/\[\[|\]\]/g, ' ')
		.replace(PAREN_REPEAT_G, (_m, a: string | undefined, b: string | undefined) => ` (x${count(a, b)}) `);
	const out: string[][] = [];
	for (const part of s.split(';')) {
		const tokens = part
			.split(PROG_SPLIT)
			.filter(Boolean)
			.map((t) => {
				const m = BARE_REPEAT.exec(t);
				return m ? `(x${count(m[1], m[2])})` : t;
			});
		if (tokens.length) out.push(tokens);
	}
	return out;
}

/** Canonical progression text: chords joined with '-', repeats after a space, lines with ' ; '. */
export function formatProg(prog: string[][]): string {
	return prog
		.map((line) => {
			let s = '';
			line.forEach((t, i) => {
				if (i > 0) s += isRepeatToken(t) || isRepeatToken(line[i - 1]) ? ' ' : '-';
				s += t;
			});
			return s;
		})
		.join(' ; ');
}

// ─── Line parsing ────────────────────────────────────────────────────────────

const HEADER_RE =
	/^\[([^[\]]+)\]\s*((?:(?:\[\[[^[\]]*\]\]|\(\([^()]*\)\)|\(\s*(?:[x×]\s*\d+|\d+\s*[x×])\s*\)|[x×]\s*\d+|\d+\s*[x×])\s*)*)$/i;
const HEADER_TOKEN_SRC = '\\[\\[([^[\\]]*)\\]\\]|\\(\\(([^()]*)\\)\\)|\\(\\s*(?:[x×]\\s*(\\d+)|(\\d+)\\s*[x×])\\s*\\)|[x×]\\s*(\\d+)|(\\d+)\\s*[x×]';
const CHORD_TOKEN = /\[\[[^[\]]*\]\]/;
const CHORD_TOKEN_G = /\[\[[^[\]]*\]\]/g;
const PROG_LINE_REST = /^(?:[\s;,|-]|\(\s*(?:[x×]\s*\d+|\d+\s*[x×])\s*\)|[x×]\s*\d+|\d+\s*[x×])*$/i;
const INLINE_SPLIT = /(\[\[[^[\]]*\]\]|\(\([^()]*\)\))/;
const WHITESPACE = /\s/;

interface HeaderInfo {
	label: string;
	prog: string[][];
	notes: string[];
	repeat: number;
}

/** `[Name]` + optional `[[prog]]`, `((note))` and repeat tokens, on a trimmed line. */
function parseHeader(t: string): HeaderInfo | null {
	const m = HEADER_RE.exec(t);
	if (!m) return null;
	const label = m[1].trim();
	if (!label) return null;
	const progParts: string[] = [];
	const notes: string[] = [];
	let repeat = 1;
	const re = new RegExp(HEADER_TOKEN_SRC, 'gi');
	let tm: RegExpExecArray | null;
	while ((tm = re.exec(m[2])) !== null) {
		if (tm[1] !== undefined) progParts.push(tm[1]);
		else if (tm[2] !== undefined) {
			const note = tm[2].trim();
			const r = BARE_REPEAT.exec(note.replace(/\s+/g, ''));
			if (r) repeat = Math.max(1, count(r[1], r[2]));
			else if (note) notes.push(note);
		} else repeat = Math.max(1, count(tm[3] ?? tm[4] ?? tm[5], tm[6]));
	}
	return { label, prog: parseProg(progParts.join(' ')), notes, repeat };
}

/** A line made only of `[[...]]` tokens (plus separators and repeats). */
function isProgLine(t: string): boolean {
	return CHORD_TOKEN.test(t) && PROG_LINE_REST.test(t.replace(CHORD_TOKEN_G, ' '));
}

function isWs(c: string): boolean {
	return c === '' || WHITESPACE.test(c);
}

function emptyWord(): Word {
	return { text: '', chords: [], notes: [] };
}

/** Stable sort by `at` (insertion sort: the arrays are tiny). */
function sortMarks<T extends { at: number }>(arr: T[]): void {
	for (let i = 1; i < arr.length; i++) {
		const x = arr[i];
		let j = i - 1;
		while (j >= 0 && arr[j].at > x.at) {
			arr[j + 1] = arr[j];
			j--;
		}
		arr[j + 1] = x;
	}
}

/** Lyric line → words with inline chords/notes attached (see module doc for the rules). */
function parseWords(line: string): Word[] {
	const parts = line.split(INLINE_SPLIT);
	const words: Word[] = [];
	let cur: Word | null = null;
	for (let i = 0; i < parts.length; i++) {
		const part = parts[i];
		if (i % 2 === 0) {
			for (let k = 0; k < part.length; k++) {
				const ch = part[k];
				if (isWs(ch)) cur = null;
				else {
					if (!cur) {
						cur = emptyWord();
						words.push(cur);
					}
					cur.text += ch;
				}
			}
			continue;
		}
		const inner = part.slice(2, -2).trim();
		if (!inner) continue;
		const after = parts[i + 1];
		const before = parts[i - 1];
		const next = after ? after[0] : i + 2 < parts.length ? parts[i + 2][0] : '';
		const prev = before ? before[before.length - 1] : i >= 2 ? parts[i - 2][parts[i - 2].length - 1] : '';
		let target: Word;
		let at: number;
		if (!isWs(next)) {
			// `[[G]]word` / `wo[[D]]rd`: on the letter that follows
			if (!cur) {
				cur = emptyWord();
				words.push(cur);
			}
			target = cur;
			at = cur.text.length;
		} else if (!isWs(prev) && cur) {
			// `word[[G]]`: on the word it closes
			target = cur;
			at = 0;
		} else {
			// `word [[G]] word`: standalone
			target = emptyWord();
			words.push(target);
			at = 0;
			cur = null;
		}
		if (part[0] === '[') target.chords.push({ at, chord: inner });
		else target.notes.push({ at, text: inner });
	}
	for (const w of words) {
		sortMarks(w.chords);
		sortMarks(w.notes);
	}
	return words;
}

function hasContent(sec: Section): boolean {
	return sec.prog.length > 0 || sec.notes.length > 0 || sec.repeat > 1 || sec.lines.some((l) => l.kind !== 'blank');
}

/** Parses a song document (cleanText is applied first). */
export function parseSheet(text: string): Sheet {
	const raw = cleanText(text)
		.split('\n')
		.map((l) => l.replace(/\s+$/, ''));
	let a = 0;
	let b = raw.length;
	while (a < b && !raw[a].trim()) a++;
	while (b > a && !raw[b - 1].trim()) b--;

	const sections: Section[] = [];
	let cur: Section | null = null;
	let ended = false;
	for (let i = a; i < b; i++) {
		const src = raw[i];
		const t = src.trim();
		if (!t) {
			if (cur) {
				cur.lines.push({ kind: 'blank' });
				if (hasContent(cur)) ended = true;
			}
			continue;
		}
		const h = parseHeader(t);
		if (h) {
			cur = { type: detectSectionType(h.label), label: h.label, prog: h.prog, notes: h.notes, repeat: h.repeat, lines: [], headerless: false, src };
			sections.push(cur);
			ended = false;
			continue;
		}
		if (!cur || ended) {
			cur = { type: cur ? cur.type : 'other', label: null, prog: [], notes: [], repeat: 1, lines: [], headerless: true };
			sections.push(cur);
			ended = false;
		}
		cur.lines.push(isProgLine(t) ? { kind: 'progression', prog: parseProg(t), src } : { kind: 'lyric', words: parseWords(src), src });
	}
	return { sections };
}

// ─── Serialization ───────────────────────────────────────────────────────────

function strArrEq(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((x, i) => x === b[i]);
}

function progEq(a: string[][], b: string[][]): boolean {
	return a.length === b.length && a.every((x, i) => strArrEq(x, b[i]));
}

function wordsEq(a: Word[], b: Word[]): boolean {
	return (
		a.length === b.length &&
		a.every((w, i) => {
			const v = b[i];
			return (
				w.text === v.text &&
				w.chords.length === v.chords.length &&
				w.notes.length === v.notes.length &&
				w.chords.every((c, k) => c.at === v.chords[k].at && c.chord === v.chords[k].chord) &&
				w.notes.every((n, k) => n.at === v.notes[k].at && n.text === v.notes[k].text)
			);
		})
	);
}

function clampAt(at: number, len: number): number {
	if (len === 0 || !Number.isFinite(at)) return 0;
	return Math.max(0, Math.min(len - 1, Math.floor(at)));
}

function serializeWord(w: Word): string {
	const len = w.text.length;
	const marks: { at: number; s: string }[] = [];
	for (const c of w.chords) marks.push({ at: clampAt(c.at, len), s: `[[${c.chord}]]` });
	for (const n of w.notes) marks.push({ at: clampAt(n.at, len), s: `((${n.text}))` });
	sortMarks(marks);
	let out = '';
	let k = 0;
	for (let i = 0; i < Math.max(1, len); i++) {
		while (k < marks.length && marks[k].at === i) out += marks[k++].s;
		if (i < len) out += w.text[i];
	}
	while (k < marks.length) out += marks[k++].s;
	return out;
}

function serializeLine(line: Line, canonical: boolean): string {
	if (line.kind === 'blank') return '';
	if (line.kind === 'progression') {
		if (!canonical && line.src !== undefined && isProgLine(line.src.trim()) && progEq(parseProg(line.src), line.prog)) return line.src;
		return `[[${formatProg(line.prog)}]]`;
	}
	if (!canonical && line.src !== undefined && wordsEq(parseWords(line.src), line.words)) return line.src;
	return line.words.map(serializeWord).join(' ');
}

function sanitizeLabel(label: string | null | undefined): string {
	return (label ?? '').replace(/[[\]\n]/g, '').trim();
}

function serializeHeader(sec: Section, canonical: boolean): string {
	const label = sanitizeLabel(sec.label) || sectionTypeLabel(sec.type);
	if (!canonical && !sec.headerless && sec.src !== undefined) {
		const h = parseHeader(sec.src.trim());
		if (h && h.label === label && progEq(h.prog, sec.prog) && strArrEq(h.notes, sec.notes) && h.repeat === sec.repeat) return sec.src;
	}
	let s = `[${label}]`;
	if (sec.prog.length) s += `[[${formatProg(sec.prog)}]]`;
	for (const n of sec.notes) s += `((${n}))`;
	if (sec.repeat > 1) s += `((x${sec.repeat}))`;
	return s;
}

/**
 * Writes a sheet back to markup. Unchanged lines keep their source text; pass `{ canonical: true }`
 * to rewrite everything in canonical form (`[[C]]` right before its letter, `[Verso][[Am-F-C-G]]`).
 */
export function serializeSheet(sheet: Sheet, opts: { canonical?: boolean } = {}): string {
	const canonical = !!opts.canonical;
	const out: string[] = [];
	sheet.sections.forEach((sec, i) => {
		const prevType = i > 0 ? sheet.sections[i - 1].type : 'other';
		const needsHeader = !sec.headerless || sec.prog.length > 0 || sec.notes.length > 0 || sec.repeat > 1 || sec.type !== prevType;
		if (needsHeader) out.push(serializeHeader(sec, canonical));
		else if (out.length && out[out.length - 1].trim() !== '') out.push('');
		for (const line of sec.lines) out.push(serializeLine(line, canonical));
	});
	return out.join('\n');
}

// ─── Reading helpers ─────────────────────────────────────────────────────────

function flattenProg(prog: string[][], expand: boolean): string[] {
	const out: string[] = [];
	for (const line of prog) {
		let segment: string[] = [];
		for (const t of line) {
			const n = repeatCount(t);
			if (n) {
				if (expand) for (let k = 1; k < n; k++) out.push(...segment);
				segment = [];
			} else if (t && !isSingleNoteToken(t)) {
				out.push(t);
				segment.push(t);
			}
		}
	}
	return out;
}

/**
 * Chord names of a section in reading order: progression lines and inline chords in line order.
 * When no lyric line has chords, the header progression comes first. `*G` notes and `(xN)` tokens
 * are skipped; `expandRepeats` plays `(xN)` and the section repeat out instead.
 */
export function chordsInOrder(section: Section, opts: { expandRepeats?: boolean } = {}): string[] {
	const expand = !!opts.expandRepeats;
	const body: string[] = [];
	let inline = false;
	for (const line of section.lines) {
		if (line.kind === 'progression') body.push(...flattenProg(line.prog, expand));
		else if (line.kind === 'lyric') {
			for (const w of line.words)
				for (const c of w.chords)
					if (c.chord && !isSingleNoteToken(c.chord) && !isRepeatToken(c.chord)) {
						body.push(c.chord);
						inline = true;
					}
		}
	}
	const once = inline ? body : [...flattenProg(section.prog, expand), ...body];
	if (!expand || section.repeat <= 1) return once;
	const out: string[] = [];
	for (let k = 0; k < section.repeat; k++) out.push(...once);
	return out;
}

// ─── Plain text ──────────────────────────────────────────────────────────────

export interface PlainWord {
	/** Index into the lyric line's `words`. */
	word: number;
	/** Offsets in plainText(sheet); `end` is exclusive. */
	start: number;
	end: number;
}

export interface PlainLine {
	kind: 'lyric' | 'blank';
	text: string;
	/** Offset of the line's first char in plainText(sheet). */
	start: number;
	section: number;
	/** Line index in the section; null for a blank inserted between sections. */
	line: number | null;
	words: PlainWord[];
}

/**
 * The lyrics without markup: one entry per lyric line that has text, single blank lines between
 * blocks (no leading, trailing or doubled blanks). Headers, progression lines, chords, notes and
 * chord-only words are dropped; words are joined with one space.
 */
export function plainLines(sheet: Sheet): PlainLine[] {
	const out: PlainLine[] = [];
	let pos = 0;
	let lastSection = -1;
	const add = (pl: PlainLine) => {
		out.push(pl);
		pos += pl.text.length + 1;
	};
	const lastIsBlank = () => out.length > 0 && out[out.length - 1].kind === 'blank';
	const blank = (section: number, line: number | null) => {
		if (out.length && !lastIsBlank()) add({ kind: 'blank', text: '', start: pos, section, line, words: [] });
	};
	sheet.sections.forEach((sec, si) =>
		sec.lines.forEach((line, li) => {
			if (line.kind === 'blank') blank(si, li);
			if (line.kind !== 'lyric' || !line.words.some((w) => w.text)) return;
			if (si !== lastSection) blank(si, null);
			lastSection = si;
			const start = pos;
			let text = '';
			const words: PlainWord[] = [];
			line.words.forEach((w, wi) => {
				if (!w.text) return;
				if (text) text += ' ';
				words.push({ word: wi, start: start + text.length, end: start + text.length + w.text.length });
				text += w.text;
			});
			add({ kind: 'lyric', text, start, section: si, line: li, words });
		}),
	);
	while (lastIsBlank()) out.pop();
	return out;
}

/** The lyrics as plain text (plainLines joined with '\n'). */
export function plainText(sheet: Sheet): string {
	return plainLines(sheet)
		.map((l) => l.text)
		.join('\n');
}

/** Offsets of a word in plainText(sheet), or null (no such word, or a chord-only word). */
export function refToOffsets(sheet: Sheet, ref: WordRef): { start: number; end: number } | null {
	for (const pl of plainLines(sheet)) {
		if (pl.kind !== 'lyric' || pl.section !== ref.section || pl.line !== ref.line) continue;
		const w = pl.words.find((x) => x.word === ref.word);
		return w ? { start: w.start, end: w.end } : null;
	}
	return null;
}

/**
 * The word at an offset of plainText(sheet), with `at` = index inside the word. An offset on a space
 * maps to the next word of the line (or the last one at the line end); blank lines give null.
 */
export function offsetToRef(sheet: Sheet, offset: number): WordRef | null {
	for (const pl of plainLines(sheet)) {
		if (pl.kind !== 'lyric' || offset < pl.start || offset > pl.start + pl.text.length) continue;
		const w = pl.words.find((x) => offset < x.end) ?? pl.words[pl.words.length - 1];
		return { section: pl.section, line: pl.line as number, word: w.word, at: Math.max(0, Math.min(offset, w.end - 1) - w.start) };
	}
	return null;
}

/** Every word overlapping the plain-text range [start, end). */
export function rangeToRefs(sheet: Sheet, start: number, end: number): WordRef[] {
	const out: WordRef[] = [];
	for (const pl of plainLines(sheet)) {
		if (pl.kind !== 'lyric') continue;
		for (const w of pl.words) if (w.start < end && w.end > start) out.push({ section: pl.section, line: pl.line as number, word: w.word });
	}
	return out;
}

// ─── Edits ───────────────────────────────────────────────────────────────────

function cloneWord(w: Word): Word {
	return { text: w.text, chords: w.chords.map((c) => ({ ...c })), notes: w.notes.map((n) => ({ ...n })) };
}

function cloneLine(l: Line): Line {
	if (l.kind === 'lyric') return { ...l, words: l.words.map(cloneWord) };
	if (l.kind === 'progression') return { ...l, prog: l.prog.map((r) => r.slice()) };
	return { kind: 'blank' };
}

function cloneSection(s: Section): Section {
	return { ...s, prog: s.prog.map((r) => r.slice()), notes: s.notes.slice(), lines: s.lines.map(cloneLine) };
}

function lyricWord(sheet: Sheet, ref: WordRef): Word | null {
	const line = sheet.sections[ref.section]?.lines[ref.line];
	if (!line || line.kind !== 'lyric') return null;
	return line.words[ref.word] ?? null;
}

/** Drops chord-only words that lost their last mark, and the line if no word is left. */
function prune(sec: Section, lineIdx: number): void {
	const line = sec.lines[lineIdx];
	if (!line || line.kind !== 'lyric') return;
	line.words = line.words.filter((w) => w.text || w.chords.length || w.notes.length);
	if (!line.words.length) sec.lines.splice(lineIdx, 1);
}

function cleanChord(chord: string): string {
	return chord.replace(/[[\]\n]/g, '').trim();
}

function cleanNote(text: string): string {
	return text.replace(/[()\n]/g, '').trim();
}

/** Applies `fn` to clones of the given sections. */
function editSections(sheet: Sheet, idxs: number[], fn: (secs: Section[]) => void): Sheet {
	const sections = sheet.sections.slice();
	const uniq = idxs.filter((x, i) => idxs.indexOf(x) === i);
	for (const i of uniq) sections[i] = cloneSection(sections[i]);
	fn(idxs.map((i) => sections[i]));
	return { ...sheet, sections };
}

function putChord(w: Word, at: number, chord: string): void {
	w.chords = w.chords.filter((c) => clampAt(c.at, w.text.length) !== at);
	if (chord) {
		w.chords.push({ at, chord });
		sortMarks(w.chords);
	}
}

/** Sets (or with null removes) the chord on a word at `ref.at` (default 0). */
export function setChord(sheet: Sheet, ref: WordRef, chord: string | null): Sheet {
	const w0 = lyricWord(sheet, ref);
	if (!w0) return sheet;
	const name = chord == null ? '' : cleanChord(chord);
	const at = clampAt(ref.at ?? 0, w0.text.length);
	return editSections(sheet, [ref.section], ([sec]) => {
		const line = sec.lines[ref.line] as LyricLine;
		putChord(line.words[ref.word], at, name);
		delete line.src;
		prune(sec, ref.line);
	});
}

/** Moves a chord (the one at `from.at`, or the word's first chord) to another word/letter. */
export function moveChord(sheet: Sheet, from: WordRef, to: WordRef): Sheet {
	const src = lyricWord(sheet, from);
	const dst = lyricWord(sheet, to);
	if (!src || !dst) return sheet;
	const fromAt = from.at === undefined ? null : clampAt(from.at, src.text.length);
	const k = fromAt === null ? (src.chords.length ? 0 : -1) : src.chords.findIndex((c) => clampAt(c.at, src.text.length) === fromAt);
	if (k < 0) return sheet;
	const toAt = clampAt(to.at ?? 0, dst.text.length);
	const same = from.section === to.section && from.line === to.line && from.word === to.word;
	if (same && clampAt(src.chords[k].at, src.text.length) === toAt) return sheet;
	const chord = src.chords[k].chord;
	return editSections(sheet, [from.section, to.section], ([fromSec, toSec]) => {
		const fromLine = fromSec.lines[from.line] as LyricLine;
		fromLine.words[from.word].chords.splice(k, 1);
		delete fromLine.src;
		const toLine = toSec.lines[to.line] as LyricLine;
		putChord(toLine.words[to.word], toAt, chord);
		delete toLine.src;
		prune(fromSec, from.line);
	});
}

/** Replaces every `from` chord in a section (inline chords, progression lines and header progression). */
export function replaceChordInSection(sheet: Sheet, sectionIdx: number, from: string, to: string): Sheet {
	const sec0 = sheet.sections[sectionIdx];
	const f = from.trim();
	const t = cleanChord(to);
	if (!sec0 || !f || !t || f === t) return sheet;
	let hits = 0;
	const swapProg = (prog: string[][]) =>
		prog.map((row) =>
			row.map((x) => {
				if (x !== f) return x;
				hits++;
				return t;
			}),
		);
	const next = editSections(sheet, [sectionIdx], ([sec]) => {
		sec.prog = swapProg(sec.prog);
		for (const line of sec.lines) {
			const before = hits;
			if (line.kind === 'progression') line.prog = swapProg(line.prog);
			else if (line.kind === 'lyric')
				for (const w of line.words)
					for (const c of w.chords)
						if (c.chord === f) {
							c.chord = t;
							hits++;
						}
			if (hits > before && line.kind !== 'blank') delete line.src;
		}
	});
	return hits ? next : sheet;
}

/** Adds an italic note `((text))` on a word at `ref.at` (default 0). */
export function addNote(sheet: Sheet, ref: WordRef, text: string): Sheet {
	const w0 = lyricWord(sheet, ref);
	const note = cleanNote(text);
	if (!w0 || !note) return sheet;
	const at = clampAt(ref.at ?? 0, w0.text.length);
	return editSections(sheet, [ref.section], ([sec]) => {
		const line = sec.lines[ref.line] as LyricLine;
		const w = line.words[ref.word];
		w.notes.push({ at, text: note });
		sortMarks(w.notes);
		delete line.src;
	});
}

/** Removes the notes of a word at `ref.at`, or all of its notes when `at` is omitted. */
export function removeNote(sheet: Sheet, ref: WordRef): Sheet {
	const w0 = lyricWord(sheet, ref);
	if (!w0 || !w0.notes.length) return sheet;
	const at = ref.at === undefined ? null : clampAt(ref.at, w0.text.length);
	return editSections(sheet, [ref.section], ([sec]) => {
		const line = sec.lines[ref.line] as LyricLine;
		const w = line.words[ref.word];
		w.notes = at === null ? [] : w.notes.filter((n) => clampAt(n.at, w.text.length) !== at);
		delete line.src;
		prune(sec, ref.line);
	});
}

/**
 * Changes a block's type and gives it a header (label default: PT-BR type name). Following headerless
 * blocks take the new type too, as they would on re-parse. The type is re-derived from the label when
 * the document is parsed again, so a custom label should contain a type keyword.
 */
export function setSectionType(sheet: Sheet, sectionIdx: number, type: SectionType, label?: string): Sheet {
	if (!sheet.sections[sectionIdx]) return sheet;
	const lbl = sanitizeLabel(label) || sectionTypeLabel(type);
	const sections = sheet.sections.slice();
	sections[sectionIdx] = { ...cloneSection(sections[sectionIdx]), type, label: lbl, headerless: false };
	for (let j = sectionIdx + 1; j < sections.length && sections[j].headerless; j++) sections[j] = { ...sections[j], type };
	return { ...sheet, sections };
}

/**
 * Starts a new section of `type` (PT-BR default label) at a line; the lines from there on move to it.
 * A headerless block that followed keeps its old type by getting its own header.
 */
export function splitSectionAt(sheet: Sheet, at: LineRef, type: SectionType): Sheet {
	const sec = sheet.sections[at.section];
	if (!sec || at.line < 0 || at.line >= sec.lines.length) return sheet;
	if (at.line === 0 && sec.headerless) return setSectionType(sheet, at.section, type);
	const head: Section = { ...cloneSection(sec), lines: sec.lines.slice(0, at.line).map(cloneLine) };
	const tail: Section = {
		type,
		label: sectionTypeLabel(type),
		prog: [],
		notes: [],
		repeat: 1,
		lines: sec.lines.slice(at.line).map(cloneLine),
		headerless: false,
	};
	const sections = [...sheet.sections.slice(0, at.section), head, tail, ...sheet.sections.slice(at.section + 1)];
	const after = sections[at.section + 2];
	if (after && after.headerless && after.type !== type)
		sections[at.section + 2] = { ...after, headerless: false, label: sectionTypeLabel(after.type) };
	return { ...sheet, sections };
}

/** Sets how many times the whole section repeats (header `((x2))`); n <= 1 removes it. */
export function setRepeat(sheet: Sheet, sectionIdx: number, n: number): Sheet {
	const sec = sheet.sections[sectionIdx];
	if (!sec) return sheet;
	const repeat = Number.isFinite(n) ? Math.max(1, Math.floor(n)) : 1;
	if (repeat === sec.repeat) return sheet;
	const sections = sheet.sections.slice();
	const next: Section = { ...cloneSection(sec), repeat };
	if (next.headerless && repeat > 1) {
		next.headerless = false;
		next.label = sectionTypeLabel(next.type);
	}
	sections[sectionIdx] = next;
	return { ...sheet, sections };
}
