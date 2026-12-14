/**
 * Print layout for the stage lyrics sheet ("Letras de palco"): one song, laid out to fill the page
 * with the biggest font that fits, black and white only.
 *
 * Pure TypeScript: Sheet (from markup.ts) → positioned drawing items (mm, top-left origin) → an SVG
 * per page (sheetSvg.ts). The app shows that SVG on screen and prints the same SVG to PDF, so the
 * preview and the paper never drift apart.
 *
 * Units: lengths in mm, font sizes in pt; e(x) = x × PT is one em of an x-pt font in mm.
 *
 * Each section type has three independent cues (side bar, label style, lyric font), so sections stay
 * distinguishable in black and white even when one cue is lost (e.g. a headerless block has no label).
 */
import { isSingleNoteToken, joinNotes, sectionTypeLabel, type Section, type SectionType, type Sheet, type Word } from './markup';
import { em, textWidth, type FontName } from './helvetica';

// ─── Settings ────────────────────────────────────────────────────────────────

export type PaperName = 'a4' | 'letter';
export type Orientation = 'portrait' | 'landscape';

export interface SheetCfg {
	paper: PaperName;
	ori: 'auto' | Orientation;
	/** 0 = auto (1..4). */
	cols: 0 | 1 | 2 | 3 | 4;
	/** Sheets allowed in auto-size mode. */
	pages: 1 | 2;
	/** Page margin in mm, 4–30. */
	margin: number;
	/** Lyric size in pt (8–120), or null to find the biggest size that fits. */
	size: number | null;
}

export const DEFAULT_SHEET_CFG: SheetCfg = { paper: 'a4', ori: 'auto', cols: 0, pages: 1, margin: 8, size: null };

/** Portrait paper sizes in mm. */
export const PAPER_MM: Record<PaperName, { W: number; H: number }> = {
	a4: { W: 210, H: 297 },
	letter: { W: 215.9, H: 279.4 },
};

function clamp(x: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, x));
}

function isNum(x: unknown): x is number {
	return typeof x === 'number' && Number.isFinite(x);
}

/** Fills missing settings with defaults and clamps the rest. */
export function normalizeSheetCfg(cfg?: Partial<SheetCfg> | null): SheetCfg {
	const c: Partial<SheetCfg> = cfg ?? {};
	const cols = c.cols === 1 || c.cols === 2 || c.cols === 3 || c.cols === 4 ? c.cols : 0;
	return {
		paper: c.paper === 'letter' ? 'letter' : 'a4',
		ori: c.ori === 'portrait' || c.ori === 'landscape' ? c.ori : 'auto',
		cols,
		pages: c.pages === 2 ? 2 : 1,
		margin: isNum(c.margin) ? clamp(c.margin, 4, 30) : DEFAULT_SHEET_CFG.margin,
		size: isNum(c.size) ? clamp(c.size, 8, 120) : null,
	};
}

// ─── Section looks ───────────────────────────────────────────────────────────

const REG: FontName = 'Helvetica';
const BOLD: FontName = 'Helvetica-Bold';
const OBL: FontName = 'Helvetica-Oblique';

export type BarStyle = 'dots' | 'line' | 'double' | 'block' | 'dashed' | 'zigzag' | 'ticks' | 'none';
/** underline · outlined box · white on black · dashed box · double box · line on top. */
export type LabelStyle = 'underline' | 'box' | 'fill' | 'dashedBox' | 'doubleBox' | 'overline';

export interface SectionLook {
	bar: BarStyle;
	label: LabelStyle;
	/** Lyric font. */
	font: FontName;
}

export const SECTION_LOOKS: Record<SectionType, SectionLook> = {
	intro: { bar: 'dots', label: 'underline', font: REG },
	verse: { bar: 'line', label: 'box', font: REG },
	pre: { bar: 'double', label: 'box', font: REG },
	chorus: { bar: 'block', label: 'fill', font: BOLD },
	bridge: { bar: 'dashed', label: 'dashedBox', font: OBL },
	solo: { bar: 'zigzag', label: 'doubleBox', font: OBL },
	outro: { bar: 'ticks', label: 'overline', font: REG },
	other: { bar: 'none', label: 'underline', font: REG },
};

// ─── Items ───────────────────────────────────────────────────────────────────

/**
 * Where an item sits: page (0-based), column (-1 for the page-1 header), left x and the top of its
 * row, all in mm from the page's top-left corner.
 */
interface At {
	page: number;
	col: number;
	x: number;
	top: number;
}

export interface TitleItem extends At {
	kind: 'title';
	baseline: number;
	text: string;
	size: number;
	w: number;
}

/** Outlined box: "Afinação: " regular + value bold. `top`/`w`/`h` are the box. */
export interface TuningItem extends At {
	kind: 'tuning';
	w: number;
	h: number;
	baseline: number;
	size: number;
	key: string;
	keyX: number;
	value: string;
	valueX: number;
}

/** Section label tag. `top` is the label row; the tag is (x, tagTop, w, h). */
export interface LabelItem extends At {
	kind: 'label';
	type: SectionType;
	style: LabelStyle;
	tagTop: number;
	w: number;
	h: number;
	text: string;
	textX: number;
	textW: number;
	baseline: number;
	size: number;
	/** Under/over line y and thickness (underline/overline styles), else 0. */
	ruleY: number;
	rule: number;
	/** Inner box inset (doubleBox), else 0. */
	inset: number;
}

export interface LyricItem extends At {
	kind: 'lyric';
	baseline: number;
	text: string;
	font: FontName;
	size: number;
	w: number;
}

/** Bold chord name (inline or in a progression). */
export interface ChordItem extends At {
	kind: 'chord';
	baseline: number;
	text: string;
	size: number;
	w: number;
}

/** Italic observation. */
export interface NoteItem extends At {
	kind: 'note';
	baseline: number;
	text: string;
	size: number;
	w: number;
}

/** `*G` single note: regular text in an outlined ellipse. */
export interface SingleItem extends At {
	kind: 'single';
	baseline: number;
	text: string;
	size: number;
	w: number;
	cx: number;
	cy: number;
	rx: number;
	ry: number;
}

/** `×3` repeat: white bold text on a black rectangle (x, y, w, h). */
export interface RepeatItem extends At {
	kind: 'repeat';
	baseline: number;
	text: string;
	size: number;
	w: number;
	y: number;
	h: number;
}

/** " · " between progression chords; the dot is centred in [x, x + w]. */
export interface SepItem extends At {
	kind: 'sep';
	baseline: number;
	size: number;
	w: number;
}

/** Outlined progression box (x, top, w, h). */
export interface BoxItem extends At {
	kind: 'box';
	w: number;
	h: number;
	group: number;
}

/**
 * └ hook of a variation line: (x, y1) → (x, y) → (x2, y). The vertical starts just under the line
 * above (its baseline + 0.2 chord em), which is a little above this row's top.
 */
export interface HookItem extends At {
	kind: 'hook';
	y1: number;
	y: number;
	x2: number;
}

/** Side bar of one section in one column: the bar column (x, top, w, h). */
export interface BarItem extends At {
	kind: 'bar';
	type: SectionType;
	style: BarStyle;
	section: number;
	w: number;
	h: number;
}

export type SheetItem =
	| TitleItem
	| TuningItem
	| LabelItem
	| LyricItem
	| ChordItem
	| NoteItem
	| SingleItem
	| RepeatItem
	| SepItem
	| BoxItem
	| HookItem
	| BarItem;

// ─── Metrics ─────────────────────────────────────────────────────────────────

const COL_GAP = 6;
const EPS = 1e-6;
/** Half of Helvetica's cap height (718/1000): centres caps on a y. */
const CAP_MID = 0.36;
/**
 * Progression row: baseline-to-row-bottom distance in chord ems. Chosen so the line under a label
 * row (pitch ×0.8) lands exactly one 1.12-em pitch below a progression sitting beside the label.
 */
const PROG_DESC = 0.585;
/** Baseline of a box's first row below the row top (chord ems): 1.05 box top + a small gap. */
const BOX_LEAD = 1.2;
const MIN_SIZE = 6;
const MAX_SIZE = 120;
const MAX_SHEETS = 12;
/** Default word before the tuning value in the head box (PT-BR); see SheetHead.tuningKey. */
const TUNING_KEY = 'Afinação';

interface M {
	/** Lyric size (pt) and its em (mm). */
	s: number;
	e: number;
	lineH: number;
	/** Title size, title line height, tuning size. */
	ts: number;
	tlh: number;
	tz: number;
	/** Label size, its em, tag height, label row height. */
	ls: number;
	els: number;
	tagH: number;
	labelRowH: number;
	/** Chord size and em, repeat text size, observation size. */
	cs: number;
	ec: number;
	rs: number;
	ns: number;
	/** Side bar column width. */
	bw: number;
	gapBefore: number;
	/** Progression pitch and baseline-to-bottom. */
	P: number;
	C: number;
	sepW: number;
	tokGap: number;
	minGap: number;
}

function metrics(s: number): M {
	const e = em(s);
	const ts = Math.min(s * 1.25, 40);
	const ls = s * 0.85;
	const els = em(ls);
	const cs = s * 0.65;
	const ec = em(cs);
	const lineH = e * 1.18;
	return {
		s,
		e,
		lineH,
		ts,
		tlh: em(ts) * 1.18,
		tz: Math.max(11, ts * 0.72),
		ls,
		els,
		tagH: els * 1.35,
		labelRowH: els * 1.75,
		cs,
		ec,
		rs: cs * 0.85,
		ns: s * 0.65,
		bw: Math.max(3.5, e * 0.7),
		gapBefore: lineH * 0.55,
		P: ec * 1.12,
		C: ec * PROG_DESC,
		sepW: textWidth(BOLD, cs, ' · '),
		tokGap: textWidth(BOLD, cs, ' '),
		minGap: ec * 0.4,
	};
}

// ─── Tokens (chords, single notes, repeats) ──────────────────────────────────

interface Tok {
	kind: 'chord' | 'single' | 'repeat';
	text: string;
	w: number;
}

/** `(x3)`, `x3`, `(3x)`, `×3`… (inline chords are not normalized by the parser). */
const ANY_REPEAT = /^\(?\s*(?:[x×]\s*(\d+)|(\d+)\s*[x×])\s*\)?$/i;

function tokenOf(raw: string, m: M): Tok {
	const t = raw.trim();
	const r = ANY_REPEAT.exec(t);
	if (r) {
		const text = `×${r[1] ?? r[2]}`;
		return { kind: 'repeat', text, w: textWidth(BOLD, m.rs, text) + m.ec * 0.55 };
	}
	if (isSingleNoteToken(t)) {
		const text = t.slice(1).trim() || '?';
		const tw = textWidth(REG, m.cs, text);
		return { kind: 'single', text, w: Math.max(tw + m.ec * 0.75, m.ec * 1.25) };
	}
	return { kind: 'chord', text: t, w: textWidth(BOLD, m.cs, t) };
}

/** Draws a token whose left edge is x, on chord baseline bl. */
function emitTok(out: SheetItem[], t: Tok, m: M, page: number, col: number, x: number, top: number, bl: number): void {
	if (t.kind === 'chord') {
		out.push({ kind: 'chord', page, col, x, top, baseline: bl, text: t.text, size: m.cs, w: t.w });
		return;
	}
	const cy = bl - m.ec * CAP_MID;
	if (t.kind === 'single') {
		out.push({ kind: 'single', page, col, x, top, baseline: bl, text: t.text, size: m.cs, w: t.w, cx: x + t.w / 2, cy, rx: t.w / 2, ry: m.ec * 0.55 });
		return;
	}
	const h = m.ec;
	out.push({ kind: 'repeat', page, col, x, top, baseline: cy + em(m.rs) * CAP_MID, text: t.text, size: m.rs, w: t.w, y: cy - h / 2, h });
}

// ─── Rows ────────────────────────────────────────────────────────────────────

/** Padded bounds of one progression line, relative to the row (content-left x, row-top y). */
interface Bound {
	g: number;
	x1: number;
	x2: number;
	y1: number;
	y2: number;
}

interface Row {
	h: number;
	/**
	 * Extra space above the row when it starts a column: progression rows after the first of their box
	 * draw (box top, chord caps, hook) above their own top, into the row before.
	 */
	lead: number;
	/** A label row: never left alone at the bottom of a column. */
	label: boolean;
	bounds: Bound[] | null;
	/** Pushes the row's items; X = content left, Y = row top (absolute mm). */
	emit(out: SheetItem[], page: number, col: number, X: number, Y: number): void;
}

interface SecPlan {
	rows: Row[];
	h: number;
	look: SectionLook;
	type: SectionType;
}

interface Ctx {
	m: M;
	/** Content width of a column (column minus side bar). */
	cwc: number;
	wraps: number;
	/** Source lines that can wrap (lyric and progression lines). */
	lines: number;
	group: number;
	/** Section header text. */
	labelOf: (sec: Section) => string;
}

// Lyric lines

interface Mark {
	x: number;
	w: number;
	tok: Tok | null;
	note: string;
}

interface WordM {
	text: string;
	textW: number;
	w: number;
	marks: Mark[];
	repeatOnly: boolean;
}

/**
 * A word with its chords/notes placed: a mark sits at the width of the text before its letter,
 * pushed right to clear the previous mark by `minGap`. Width = max(text, marks).
 */
function measureWord(word: Word, font: FontName, m: M): WordM {
	const text = word.text;
	const textW = text ? textWidth(font, m.s, text) : 0;
	const raw: { at: number; ord: number; tok: Tok | null; note: string }[] = [];
	for (const c of word.chords) if (c.chord.trim()) raw.push({ at: c.at, ord: 0, tok: tokenOf(c.chord, m), note: '' });
	for (const n of word.notes) if (n.text.trim()) raw.push({ at: n.at, ord: 1, tok: null, note: n.text.trim() });
	raw.sort((a, b) => a.at - b.at || a.ord - b.ord);
	const marks: Mark[] = [];
	let end = 0;
	for (const r of raw) {
		const at = isNum(r.at) ? clamp(Math.floor(r.at), 0, text.length) : 0;
		let x = at > 0 ? textWidth(font, m.s, text.slice(0, at)) : 0;
		if (marks.length) x = Math.max(x, end + m.minGap);
		const w = r.tok ? r.tok.w : textWidth(OBL, m.ns, r.note);
		marks.push({ x, w, tok: r.tok, note: r.note });
		end = x + w;
	}
	return { text, textW, w: Math.max(textW, end), marks, repeatOnly: !text && marks.length > 0 && marks.every((k) => k.tok !== null && k.tok.kind === 'repeat') };
}

function lyricRows(words: Word[], font: FontName, ctx: Ctx): Row[] | null {
	const { m, cwc } = ctx;
	const space = textWidth(font, m.s, ' ');
	// Units: a repeat-only word sticks to the word before it.
	const units: { ws: WordM[]; w: number }[] = [];
	for (const word of words) {
		const wm = measureWord(word, font, m);
		const last = units[units.length - 1];
		if (wm.repeatOnly && last) {
			last.ws.push(wm);
			last.w += space + wm.w;
		} else units.push({ ws: [wm], w: wm.w });
	}
	const indent = m.e * 0.9;
	const rows: { w: WordM; x: number }[][] = [[]];
	let x = 0;
	for (const u of units) {
		if (u.w > cwc + EPS) return null;
		let row = rows[rows.length - 1];
		if (row.length) {
			if (x + space + u.w > cwc + EPS) {
				ctx.wraps++;
				row = [];
				rows.push(row);
				x = u.w <= cwc - indent + EPS ? indent : 0;
			} else x += space;
		}
		u.ws.forEach((wm, i) => {
			if (i) x += space;
			row.push({ w: wm, x });
			x += wm.w;
		});
	}
	return rows
		.filter((r) => r.length)
		.map((placed) => {
			const hasMarks = placed.some((p) => p.w.marks.length > 0);
			const hasText = placed.some((p) => p.w.text);
			const strip = hasMarks ? m.ec * 1.15 : 0;
			const h = strip + (hasText ? m.lineH : m.e * 0.35);
			return {
				h,
				lead: 0,
				label: false,
				bounds: null,
				emit(out, page, col, X, Y) {
					const bl = Y + strip + m.e * 0.9;
					const cbl = Y + strip * 0.8;
					for (const p of placed) {
						const wx = X + p.x;
						if (p.w.text) out.push({ kind: 'lyric', page, col, x: wx, top: Y, baseline: bl, text: p.w.text, font, size: m.s, w: p.w.textW });
						for (const k of p.w.marks) {
							if (k.tok) emitTok(out, k.tok, m, page, col, wx + k.x, Y, cbl);
							else out.push({ kind: 'note', page, col, x: wx + k.x, top: Y, baseline: cbl, text: k.note, size: m.ns, w: k.w });
						}
					}
				},
			} satisfies Row;
		});
}

// Progressions

interface PUnit {
	toks: Tok[];
	w: number;
}

/** Tokens → units; a repeat sticks to the chord before it so a wrap never strands it. */
function progUnits(tokens: string[], m: M): PUnit[] {
	const units: PUnit[] = [];
	for (const raw of tokens) {
		if (!raw.trim()) continue;
		const t = tokenOf(raw, m);
		const last = units[units.length - 1];
		if (t.kind === 'repeat' && last) {
			last.toks.push(t);
			last.w += m.tokGap + t.w;
		} else units.push({ toks: [t], w: t.w });
	}
	return units;
}

function unitsWidth(units: PUnit[], m: M): number {
	let w = 0;
	units.forEach((u, i) => (w += u.w + (i ? m.sepW : 0)));
	return w;
}

interface PSub {
	end: number;
	parts: { x: number; u: PUnit; sepX: number | null }[];
}

/** Places units from startX, wrapping chord by chord at maxX. */
function wrapProg(units: PUnit[], startX: number, maxX: number, ctx: Ctx): PSub[] | null {
	const { m } = ctx;
	const subs: PSub[] = [{ end: startX, parts: [] }];
	let x = startX;
	for (const u of units) {
		if (startX + u.w > maxX + EPS) return null;
		let sub = subs[subs.length - 1];
		let sepX: number | null = null;
		if (sub.parts.length) {
			if (x + m.sepW + u.w > maxX + EPS) {
				ctx.wraps++;
				sub = { end: startX, parts: [] };
				subs.push(sub);
				x = startX;
			} else {
				sepX = x;
				x += m.sepW;
			}
		}
		sub.parts.push({ x, u, sepX });
		x += u.w;
		sub.end = x;
	}
	return subs;
}

function emitSub(out: SheetItem[], sub: PSub, m: M, page: number, col: number, X: number, top: number, bl: number): void {
	for (const p of sub.parts) {
		if (p.sepX !== null) out.push({ kind: 'sep', page, col, x: X + p.sepX, top, baseline: bl, size: m.cs, w: m.sepW });
		let x = X + p.x;
		for (const t of p.u.toks) {
			emitTok(out, t, m, page, col, x, top, bl);
			x += t.w + m.tokGap;
		}
	}
}

interface PLine {
	units: PUnit[];
	variation: boolean;
}

/**
 * Rows of a boxed progression. `base` is where non-variation lines start; variations are indented
 * 1.4 em and hooked. Row pitch 1.12 chord em; the first row ×firstMul, the last adds ×0.35.
 */
function progBlock(lines: PLine[], base: number, maxX: number, firstMul: number, g: number, ctx: Ctx): Row[] | null {
	const { m } = ctx;
	const subs: { sub: PSub; hook: boolean }[] = [];
	for (const line of lines) {
		if (!line.units.length) continue;
		const startX = line.variation ? base + m.ec * 1.4 : base;
		const wrapped = wrapProg(line.units, startX, maxX, ctx);
		if (!wrapped) return null;
		wrapped.forEach((sub, i) => subs.push({ sub, hook: line.variation && i === 0 }));
	}
	return subs.map(({ sub, hook }, k) => {
		const hb = (k === 0 ? firstMul : 1) * m.P;
		const h = hb + (k === subs.length - 1 ? m.P * 0.35 : 0);
		const bl = hb - m.C;
		return {
			h,
			lead: Math.max(0, m.ec * BOX_LEAD - bl),
			label: false,
			bounds: [{ g, x1: base - m.ec * 0.6, x2: sub.end + m.ec * 0.6, y1: bl - m.ec * 1.05, y2: bl + m.ec * 0.38 }],
			emit(out, page, col, X, Y) {
				if (hook) {
					const hx = X + base + m.ec * 0.6;
					out.push({ kind: 'hook', page, col, x: hx, top: Y, y1: Y + bl - m.P + m.ec * 0.2, y: Y + bl - m.ec * CAP_MID, x2: hx + m.ec * 0.75 });
				}
				emitSub(out, sub, m, page, col, X, Y, Y + bl);
			},
		} satisfies Row;
	});
}

// Observations

function noteRows(text: string, ctx: Ctx): Row[] | null {
	const { m, cwc } = ctx;
	const en = em(m.ns);
	const lines: string[] = [];
	let cur = '';
	for (const w of text.split(/\s+/).filter(Boolean)) {
		if (textWidth(OBL, m.ns, w) > cwc + EPS) return null;
		const cand = cur ? `${cur} ${w}` : w;
		if (cur && textWidth(OBL, m.ns, cand) > cwc + EPS) {
			lines.push(cur);
			cur = w;
		} else cur = cand;
	}
	if (cur) lines.push(cur);
	return lines.map((t) => {
		const w = textWidth(OBL, m.ns, t);
		return {
			h: en * 1.4,
			lead: 0,
			label: false,
			bounds: null,
			emit(out, page, col, X, Y) {
				out.push({ kind: 'note', page, col, x: X, top: Y, baseline: Y + en, text: t, size: m.ns, w });
			},
		} satisfies Row;
	});
}

// Section header: label row (+ progression beside it + note), progression rows, note rows

function headerRows(sec: Section, look: SectionLook, ctx: Ctx): Row[] | null {
	const { m, cwc } = ctx;
	const text = ctx.labelOf(sec);
	const style = look.label;
	const textW = textWidth(BOLD, m.ls, text);
	const inset = style === 'doubleBox' ? Math.min(0.8, m.els * 0.2) : 0;
	const padX = style === 'underline' || style === 'overline' ? 0 : m.els * 0.35 + inset;
	const tagW = textW + 2 * padX;
	let labelW = tagW;
	let rep: { text: string; x: number; w: number } | null = null;
	if (sec.repeat > 1) {
		const rt = `×${sec.repeat}`;
		const rtW = textWidth(BOLD, m.ls * 0.85, rt);
		rep = { text: rt, x: tagW + m.els * 0.4, w: rtW + m.els * 0.55 };
		labelW = rep.x + rep.w;
	}
	if (labelW > cwc + EPS) return null;

	const rowH = m.labelRowH;
	const tagTop = (rowH - m.tagH) / 2;
	const lbl = tagTop + m.tagH / 2 + m.els * CAP_MID;
	const rule = Math.max(0.4, m.els * 0.08);
	const ruleY = style === 'underline' ? lbl + m.els * 0.2 : style === 'overline' ? lbl - m.els * 0.95 : 0;

	const rows: Row[] = [];
	let labelBounds: Bound[] | null = null;
	let besideSub: PSub | null = null;
	const besideBl = rowH / 2 + m.ec * ((1.05 - 0.38) / 2);
	let afterX = labelW;

	const plines = sec.prog.filter((l) => l.length > 0).map((tokens, i) => ({ units: progUnits(tokens, m), variation: i > 0 }));
	const progLines = plines.filter((l) => l.units.length > 0);
	if (progLines.length) {
		ctx.lines += progLines.length;
		const g = ctx.group++;
		const maxX = cwc - m.ec * 0.6;
		const base = labelW + m.els * 0.9;
		const widths = progLines.map((l) => unitsWidth(l.units, m));
		const beside = !progLines[0].variation && widths.every((w, i) => base + (progLines[i].variation ? m.ec * 1.4 : 0) + w <= maxX + EPS);
		if (beside) {
			const subs = wrapProg(progLines[0].units, base, maxX, ctx);
			if (!subs || subs.length !== 1) return null;
			besideSub = subs[0];
			labelBounds = [{ g, x1: base - m.ec * 0.6, x2: besideSub.end + m.ec * 0.6, y1: besideBl - m.ec * 1.05, y2: besideBl + m.ec * 0.38 }];
			const rest = progBlock(progLines.slice(1), base, maxX, 0.8, g, ctx);
			if (!rest) return null;
			rows.push(...rest);
			afterX = Math.max(...widths.map((w, i) => base + (progLines[i].variation ? m.ec * 1.4 : 0) + w)) + m.ec * 0.6;
		} else {
			const block = progBlock(progLines, m.ec * 0.6, maxX, 1.6, g, ctx);
			if (!block) return null;
			rows.push(...block);
		}
	}

	let noteOnRow: { x: number; text: string; w: number } | null = null;
	if (sec.notes.length) {
		const nt = joinNotes(sec.notes);
		const nw = textWidth(OBL, m.ns, nt);
		const nx = afterX + m.els * 0.5;
		if (nx + nw <= cwc + EPS) noteOnRow = { x: nx, text: nt, w: nw };
		else {
			const nr = noteRows(nt, ctx);
			if (!nr) return null;
			rows.push(...nr);
		}
	}

	const sub = besideSub;
	const note = noteOnRow;
	const labelRow: Row = {
		h: rowH,
		lead: 0,
		label: true,
		bounds: labelBounds,
		emit(out, page, col, X, Y) {
			out.push({
				kind: 'label',
				page,
				col,
				x: X,
				top: Y,
				type: sec.type,
				style,
				tagTop: Y + tagTop,
				w: tagW,
				h: m.tagH,
				text,
				textX: X + padX,
				textW,
				baseline: Y + lbl,
				size: m.ls,
				ruleY: ruleY ? Y + ruleY : 0,
				rule: ruleY ? rule : 0,
				inset,
			});
			if (rep) {
				const rh = m.tagH * 0.8;
				const cy = Y + rowH / 2;
				out.push({ kind: 'repeat', page, col, x: X + rep.x, top: Y, baseline: cy + em(m.ls * 0.85) * CAP_MID, text: rep.text, size: m.ls * 0.85, w: rep.w, y: cy - rh / 2, h: rh });
			}
			if (sub) emitSub(out, sub, m, page, col, X, Y, Y + besideBl);
			if (note) out.push({ kind: 'note', page, col, x: X + note.x, top: Y, baseline: Y + lbl, text: note.text, size: m.ns, w: note.w });
		},
	};
	return [labelRow, ...rows];
}

function sectionPlan(sec: Section, ctx: Ctx): SecPlan | null {
	const { m } = ctx;
	const look = SECTION_LOOKS[sec.type] ?? SECTION_LOOKS.other;
	const rows: Row[] = [];
	if (sec.label !== null || sec.prog.length > 0 || sec.notes.length > 0 || sec.repeat > 1) {
		const hr = headerRows(sec, look, ctx);
		if (!hr) return null;
		rows.push(...hr);
	}
	const lines = sec.lines;
	let i = 0;
	while (i < lines.length) {
		const line = lines[i];
		if (line.kind === 'lyric') {
			i++;
			if (!line.words.length) continue;
			ctx.lines++;
			const lr = lyricRows(line.words, look.font, ctx);
			if (!lr) return null;
			rows.push(...lr);
		} else if (line.kind === 'progression') {
			// consecutive progression lines share one box
			const run: PLine[] = [];
			while (i < lines.length) {
				const l = lines[i];
				if (l.kind !== 'progression') break;
				l.prog.forEach((tokens, k) => {
					const units = progUnits(tokens, m);
					if (units.length) run.push({ units, variation: k > 0 });
				});
				ctx.lines += l.prog.length;
				i++;
			}
			if (run.length) {
				const block = progBlock(run, m.ec * 0.6, ctx.cwc - m.ec * 0.6, 1.6, ctx.group++, ctx);
				if (!block) return null;
				rows.push(...block);
			}
		} else i++;
	}
	let h = 0;
	for (const r of rows) h += r.h;
	return { rows, h, look, type: sec.type };
}

// ─── Header (page 1 only) ────────────────────────────────────────────────────

interface HeadPlan {
	h: number;
	emit(out: SheetItem[]): void;
}

/** Greedy word wrap; a word wider than maxW is broken between characters. */
function wrapText(text: string, font: FontName, size: number, maxW: number): string[] {
	const lines: string[] = [];
	let cur = '';
	for (let w of text.split(/\s+/).filter(Boolean)) {
		while (textWidth(font, size, w) > maxW + EPS) {
			if (cur) {
				lines.push(cur);
				cur = '';
			}
			const chars = Array.from(w);
			let n = 1;
			while (n < chars.length && textWidth(font, size, chars.slice(0, n + 1).join('')) <= maxW + EPS) n++;
			lines.push(chars.slice(0, n).join(''));
			w = chars.slice(n).join('');
		}
		if (!w) continue;
		const cand = cur ? `${cur} ${w}` : w;
		if (cur && textWidth(font, size, cand) > maxW + EPS) {
			lines.push(cur);
			cur = w;
		} else cur = cand;
	}
	if (cur) lines.push(cur);
	return lines;
}

function headPlan(title: string, tuning: string, tuningKey: string, m: M, W: number, margin: number): HeadPlan | null {
	const full = W - 2 * margin;
	const lines = title ? wrapText(title, BOLD, m.ts, full) : [];
	const ets = em(m.ts);
	let h = lines.length * m.tlh;
	let tun: TuningItem | null = null;
	if (tuning) {
		const tz = m.tz;
		const ez = em(tz);
		const keyText = `${tuningKey}: `;
		const keyW = textWidth(REG, tz, keyText);
		const valW = textWidth(BOLD, tz, tuning);
		const padX = ez * 0.5;
		const bw = keyW + valW + 2 * padX;
		const bh = ez * 1.45;
		if (bw > full + EPS) return null;
		const lastW = lines.length ? textWidth(BOLD, m.ts, lines[lines.length - 1]) : 0;
		const gap = ets * 0.6;
		let x: number;
		let cy: number;
		if (lines.length && lastW + gap + bw <= full + EPS) {
			const lineTop = margin + (lines.length - 1) * m.tlh;
			x = margin + lastW + gap;
			cy = Math.max(lineTop + ets * 0.9 - ets * CAP_MID, lineTop + bh / 2);
		} else {
			const rowTop = margin + h + 1.5;
			x = margin;
			cy = rowTop + (ez * 1.7) / 2;
			h += ez * 1.7 + 3;
		}
		const top = cy - bh / 2;
		tun = { kind: 'tuning', page: 0, col: -1, x, top, w: bw, h: bh, baseline: cy + ez * CAP_MID, size: tz, key: keyText.trim(), keyX: x + padX, value: tuning, valueX: x + padX + keyW };
	}
	if (lines.length || tun) h += 3;
	const tuningItem = tun;
	return {
		h,
		emit(out) {
			lines.forEach((t, i) => {
				const top = margin + i * m.tlh;
				out.push({ kind: 'title', page: 0, col: -1, x: margin, top, baseline: top + ets * 0.9, text: t, size: m.ts, w: textWidth(BOLD, m.ts, t) });
			});
			if (tuningItem) out.push(tuningItem);
		},
	};
}

// ─── Flow ────────────────────────────────────────────────────────────────────

interface Placed {
	row: Row;
	sec: number;
	page: number;
	col: number;
	/** Row top. */
	y: number;
	/** Lead added above the row (it started a column). */
	lead: number;
}

interface Plan {
	m: M;
	W: number;
	H: number;
	margin: number;
	cols: number;
	cw: number;
	head: HeadPlan;
	secs: (SecPlan | null)[];
	placed: Placed[];
	pagesUsed: number;
	wraps: number;
	splits: number;
	lines: number;
	size: number;
}

/**
 * Flows sections into columns, then pages. A section that doesn't fit in the rest of the column but
 * fits in an empty one moves whole to the next column; otherwise it splits (one split per column
 * break). A label row never ends a column alone. Null when the last allowed page runs out.
 */
function flow(secs: (SecPlan | null)[], m: M, cols: number, pages: number, top1: number, top: number, bottom: number): { placed: Placed[]; splits: number; pagesUsed: number } | null {
	const placed: Placed[] = [];
	let page = 0;
	let col = 0;
	let y = top1;
	let splits = 0;
	const colTop = (p: number) => (p === 0 ? top1 : top);
	const advance = (): boolean => {
		col++;
		if (col >= cols) {
			col = 0;
			page++;
		}
		if (page >= pages) return false;
		y = colTop(page);
		return true;
	};
	for (let si = 0; si < secs.length; si++) {
		const sec = secs[si];
		if (!sec || !sec.rows.length) continue;
		const atTop = y <= colTop(page) + EPS;
		const gap = atTop ? 0 : m.gapBefore;
		const place = (row: Row) => {
			const lead = y <= colTop(page) + EPS ? row.lead : 0;
			y += lead;
			placed.push({ row, sec: si, page, col, y, lead });
			y += row.h;
		};
		if (y + gap + sec.h <= bottom + EPS) {
			y += gap;
			sec.rows.forEach(place);
			continue;
		}
		const nextPage = col + 1 >= cols ? page + 1 : page;
		const nextH = nextPage < pages ? bottom - colTop(nextPage) : -1;
		if (!atTop && sec.h <= nextH + EPS) {
			if (!advance()) return null;
			sec.rows.forEach(place);
			continue;
		}
		y += gap;
		let any = false;
		for (let k = 0; k < sec.rows.length; k++) {
			const row = sec.rows[k];
			const need = row.label && k + 1 < sec.rows.length ? row.h + sec.rows[k + 1].h : row.h;
			if (y + need > bottom + EPS && y > colTop(page) + EPS) {
				if (!advance()) return null;
				if (any) splits++;
			}
			if (y + (y <= colTop(page) + EPS ? row.lead : 0) + row.h > bottom + EPS) return null;
			place(row);
			any = true;
		}
	}
	const last = placed[placed.length - 1];
	return { placed, splits, pagesUsed: last ? last.page + 1 : 1 };
}

export interface SheetHead {
	title?: string;
	/** Tuning/capo text shown after "Afinação: "; the box is omitted when empty. */
	tuningLabel?: string;
	/** Word before the tuning value (a colon is added). Default "Afinação". */
	tuningKey?: string;
	/** A section's header text. Default: its label as written, else the PT-BR type name. */
	labelOf?: (sec: Section) => string;
}

const defaultLabelOf = (sec: Section): string => sec.label ?? sectionTypeLabel(sec.type);

function cleanHead(s: string | undefined): string {
	return (s ?? '').replace(/\s+/g, ' ').trim();
}

function plan(sheet: Sheet, W: number, H: number, margin: number, cols: number, pages: number, size: number, head: SheetHead): Plan | null {
	const m = metrics(size);
	const cw = (W - 2 * margin - COL_GAP * (cols - 1)) / cols;
	const cwc = cw - m.bw;
	if (cwc <= 0) return null;
	const hp = headPlan(cleanHead(head.title), cleanHead(head.tuningLabel), cleanHead(head.tuningKey) || TUNING_KEY, m, W, margin);
	if (!hp) return null;
	const top1 = margin + hp.h;
	const bottom = H - margin;
	if (top1 >= bottom) return null;
	const ctx: Ctx = { m, cwc, wraps: 0, lines: 0, group: 0, labelOf: head.labelOf ?? defaultLabelOf };
	const secs: (SecPlan | null)[] = [];
	for (const sec of sheet.sections) {
		const sp = sectionPlan(sec, ctx);
		if (!sp) return null;
		secs.push(sp);
	}
	const fl = flow(secs, m, cols, pages, top1, margin, bottom);
	if (!fl) return null;
	return { m, W, H, margin, cols, cw, head: hp, secs, placed: fl.placed, pagesUsed: fl.pagesUsed, wraps: ctx.wraps, splits: fl.splits, lines: ctx.lines, size };
}

/** Bars and boxes first (they sit under the text), then the header and the rows' items. */
function materialize(p: Plan): SheetItem[] {
	const items: SheetItem[] = [];
	p.head.emit(items);
	const boxes = new Map<string, { g: number; page: number; col: number; x1: number; x2: number; y1: number; y2: number }>();
	const bars = new Map<string, { sec: number; page: number; col: number; y1: number; y2: number }>();
	for (const pl of p.placed) {
		const colX = p.margin + pl.col * (p.cw + COL_GAP);
		const X = colX + p.m.bw;
		pl.row.emit(items, pl.page, pl.col, X, pl.y);
		for (const b of pl.row.bounds ?? []) {
			const key = `${b.g}:${pl.page}:${pl.col}`;
			const u = boxes.get(key);
			const x1 = X + b.x1;
			const x2 = X + b.x2;
			const y1 = pl.y + b.y1;
			const y2 = pl.y + b.y2;
			if (!u) boxes.set(key, { g: b.g, page: pl.page, col: pl.col, x1, x2, y1, y2 });
			else {
				u.x1 = Math.min(u.x1, x1);
				u.x2 = Math.max(u.x2, x2);
				u.y1 = Math.min(u.y1, y1);
				u.y2 = Math.max(u.y2, y2);
			}
		}
		const bk = `${pl.sec}:${pl.page}:${pl.col}`;
		const bar = bars.get(bk);
		if (!bar) bars.set(bk, { sec: pl.sec, page: pl.page, col: pl.col, y1: pl.y - pl.lead, y2: pl.y + pl.row.h });
		else bar.y2 = Math.max(bar.y2, pl.y + pl.row.h);
	}
	const under: SheetItem[] = [];
	for (const b of bars.values()) {
		const sp = p.secs[b.sec];
		if (!sp || sp.look.bar === 'none') continue;
		under.push({ kind: 'bar', page: b.page, col: b.col, x: p.margin + b.col * (p.cw + COL_GAP), top: b.y1, w: p.m.bw, h: b.y2 - b.y1, type: sp.type, style: sp.look.bar, section: b.sec });
	}
	for (const b of boxes.values()) under.push({ kind: 'box', page: b.page, col: b.col, x: b.x1, top: b.y1, w: b.x2 - b.x1, h: b.y2 - b.y1, group: b.g });
	return [...under, ...items];
}

export interface LayoutOut {
	items: SheetItem[];
	/** Pages actually used. */
	pages: number;
	/** Continuation rows (lyric and progression). */
	wraps: number;
	/** Column breaks inside a section. */
	splits: number;
	/** Source lines that can wrap (lyric + progression lines): the denominator of the wrap ratio. */
	lyricRows: number;
	size: number;
	cols: number;
	/** Column width in mm. */
	cw: number;
}

/**
 * Lays a sheet out at a fixed lyric size on W×H mm pages with `cols` columns and at most `pages`
 * pages. Null when it doesn't fit (a word, label or chord group wider than its column, or out of
 * columns on the last page).
 */
export function layout(sheet: Sheet, W: number, H: number, margin: number, cols: number, pages: number, size: number, head: SheetHead = {}): LayoutOut | null {
	const p = plan(sheet, W, H, margin, cols, pages, size, head);
	if (!p) return null;
	return { items: materialize(p), pages: p.pagesUsed, wraps: p.wraps, splits: p.splits, lyricRows: p.lines, size, cols, cw: p.cw };
}

// ─── Solver ──────────────────────────────────────────────────────────────────

/** size × (1 − min(0.6, wraps/lines × 1.2)) × (1 − splits × 0.03). */
export function sheetScore(size: number, wraps: number, lines: number, splits: number): number {
	return size * (1 - Math.min(0.6, (wraps / Math.max(1, lines)) * 1.2)) * Math.max(0, 1 - splits * 0.03);
}

/** Why a solved sheet is not ideal; `SolveOptions.warningText` words it. */
export type SheetWarning = { kind: 'noFit' } | { kind: 'sheets'; sheets: number } | { kind: 'smallFont' };

/** Default (PT-BR) warning text. */
export function sheetWarningText(w: SheetWarning): string {
	switch (w.kind) {
		case 'noFit':
			return 'não coube';
		case 'sheets':
			return `precisou de ${w.sheets} folhas`;
		case 'smallFont':
			return 'fonte pequena para o palco';
	}
}

export interface SolveOptions extends SheetHead {
	cfg?: Partial<SheetCfg> | null;
	/** Text for each warning. Default: sheetWarningText (PT-BR). */
	warningText?: (w: SheetWarning) => string;
}

export interface SheetResult {
	items: SheetItem[];
	/** Pages used (≥ 1). */
	pages: number;
	/** Oriented page size in mm. */
	paper: { W: number; H: number; name: PaperName };
	orientation: Orientation;
	cols: number;
	/** Lyric size in pt. */
	size: number;
	margin: number;
	title: string;
	/** Worded by `SolveOptions.warningText`; by default PT-BR: "fonte pequena para o palco", "não coube", "precisou de N folhas". */
	warnings: string[];
	wraps: number;
	splits: number;
	score: number;
	/** layout() calls the solve needed. */
	layoutCalls: number;
}

/**
 * Picks orientation, columns and lyric size for a song.
 *
 * Auto size: for every orientation × column count allowed by cfg, binary-search the biggest size
 * (6–120 pt, to 0.25 pt) that fits in cfg.pages sheets and keep the best sheetScore. Forced size:
 * keep the size and take the fewest sheets (from cfg.pages up to 12) where some orientation × cols
 * fits, preferring the lowest pages×1000 + splits×10 + wraps.
 */
export function solveSheet(sheet: Sheet, opts: SolveOptions = {}): SheetResult {
	const cfg = normalizeSheetCfg(opts.cfg);
	const head: SheetHead = { title: cleanHead(opts.title), tuningLabel: cleanHead(opts.tuningLabel), tuningKey: opts.tuningKey, labelOf: opts.labelOf };
	const warningText = opts.warningText ?? sheetWarningText;
	const paper = PAPER_MM[cfg.paper];
	const oris: Orientation[] = cfg.ori === 'auto' ? ['portrait', 'landscape'] : [cfg.ori];
	const colsList: number[] = cfg.cols ? [cfg.cols] : [1, 2, 3, 4];
	const dims = (o: Orientation) => (o === 'portrait' ? { W: paper.W, H: paper.H } : { W: paper.H, H: paper.W });
	let calls = 0;
	const run = (o: Orientation, cols: number, pages: number, size: number): Plan | null => {
		calls++;
		const d = dims(o);
		return plan(sheet, d.W, d.H, cfg.margin, cols, pages, size, head);
	};
	const fewestSheets = (size: number, from: number): { p: Plan; o: Orientation } | null => {
		for (let n = from; n <= MAX_SHEETS; n++) {
			let best: { p: Plan; o: Orientation; cost: number } | null = null;
			for (const o of oris)
				for (const cols of colsList) {
					const p = run(o, cols, n, size);
					if (!p) continue;
					const cost = p.pagesUsed * 1000 + p.splits * 10 + p.wraps;
					if (!best || cost < best.cost) best = { p, o, cost };
				}
			if (best) return best;
		}
		return null;
	};

	const warnings: string[] = [];
	let chosen: { p: Plan; o: Orientation } | null = null;
	if (cfg.size !== null) {
		chosen = fewestSheets(cfg.size, cfg.pages);
	} else {
		let best: { p: Plan; o: Orientation; score: number } | null = null;
		for (const o of oris)
			for (const cols of colsList) {
				let lo = MIN_SIZE;
				let hi = MAX_SIZE;
				let found: Plan | null = null;
				while (hi - lo > 0.25) {
					const mid = (lo + hi) / 2;
					const p = run(o, cols, cfg.pages, mid);
					if (p) {
						lo = mid;
						found = p;
					} else hi = mid;
				}
				if (!found) found = run(o, cols, cfg.pages, MIN_SIZE);
				if (!found) continue;
				const sc = sheetScore(found.size, found.wraps, found.lines, found.splits);
				if (!best || sc > best.score + EPS) best = { p: found, o, score: sc };
			}
		chosen = best ?? fewestSheets(MIN_SIZE, cfg.pages + 1);
	}

	if (!chosen) {
		const o = oris[0];
		return {
			items: [],
			pages: 1,
			paper: { ...dims(o), name: cfg.paper },
			orientation: o,
			cols: colsList[0],
			size: cfg.size ?? MIN_SIZE,
			margin: cfg.margin,
			title: head.title ?? '',
			warnings: [warningText({ kind: 'noFit' })],
			wraps: 0,
			splits: 0,
			score: 0,
			layoutCalls: calls,
		};
	}
	const { p, o } = chosen;
	if (p.pagesUsed > cfg.pages) warnings.push(warningText({ kind: 'sheets', sheets: p.pagesUsed }));
	if (p.size < 16) warnings.push(warningText({ kind: 'smallFont' }));
	return {
		items: materialize(p),
		pages: p.pagesUsed,
		paper: { W: p.W, H: p.H, name: cfg.paper },
		orientation: o,
		cols: p.cols,
		size: p.size,
		margin: cfg.margin,
		title: head.title ?? '',
		warnings,
		wraps: p.wraps,
		splits: p.splits,
		score: sheetScore(p.size, p.wraps, p.lines, p.splits),
		layoutCalls: calls,
	};
}
