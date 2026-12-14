/**
 * Helvetica text measurement from the standard Adobe AFM advance widths (Core 14 fonts), for the
 * WinAnsi / Latin-1 character set. Widths are in 1/1000 em; Helvetica-Oblique uses the regular widths.
 * Kerning is ignored (browsers kern slightly tighter, never wider).
 *
 * Characters outside the tables fall back to their NFD base letter (so "ẽ" measures as "e"),
 * combining marks are 0, wide CJK/emoji ranges are 1000, anything else an average letter.
 */

export type FontName = 'Helvetica' | 'Helvetica-Bold' | 'Helvetica-Oblique';

/** One typographic point in mm. */
export const PT = 25.4 / 72;

/** One em of a `sizePt` font, in mm. */
export function em(sizePt: number): number {
	return sizePt * PT;
}

// Codes 32..126 (WinAnsi: 39 = quotesingle, 96 = grave).
// prettier-ignore
const REG_ASCII = [
	278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, // space ! " # $ % & ' ( ) * + , - . /
	556, 556, 556, 556, 556, 556, 556, 556, 556, 556, // 0-9
	278, 278, 584, 584, 584, 556, 1015, // : ; < = > ? @
	667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, // A-M
	722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, // N-Z
	278, 278, 278, 469, 556, 333, // [ \ ] ^ _ `
	556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, // a-m
	556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, // n-z
	334, 260, 334, 584, // { | } ~
];

// prettier-ignore
const BOLD_ASCII = [
	278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
	556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
	333, 333, 584, 584, 584, 611, 975,
	722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833,
	722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
	333, 278, 333, 584, 556, 333,
	556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889,
	611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500,
	389, 280, 389, 584,
];

// Codes 160..255 (Latin-1 = WinAnsi upper half).
// prettier-ignore
const REG_LATIN1 = [
	278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, // nbsp ¡ ¢ £ ¤ ¥ ¦ § ¨ © ª « ¬ shy ® ¯
	400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611, // ° ± ² ³ ´ µ ¶ · ¸ ¹ º » ¼ ½ ¾ ¿
	667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, // À-Ï
	722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, // Ð-ß
	556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, // à-ï
	556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500, // ð-ÿ
];

// prettier-ignore
const BOLD_LATIN1 = [
	278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333,
	400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611,
	722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
	722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
	556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278,
	611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556,
];

/** WinAnsi 128..159, keyed by Unicode code point: [regular, bold]. */
const WIN_EXTRA: Record<number, readonly [number, number]> = {
	0x20ac: [556, 556], // Euro
	0x201a: [222, 278], // quotesinglbase
	0x0192: [556, 556], // florin
	0x201e: [333, 500], // quotedblbase
	0x2026: [1000, 1000], // ellipsis
	0x2020: [556, 556], // dagger
	0x2021: [556, 556], // daggerdbl
	0x02c6: [333, 333], // circumflex
	0x2030: [1000, 1000], // perthousand
	0x0160: [667, 667], // Scaron
	0x2039: [333, 333], // guilsinglleft
	0x0152: [1000, 1000], // OE
	0x017d: [611, 611], // Zcaron
	0x2018: [222, 278], // quoteleft
	0x2019: [222, 278], // quoteright
	0x201c: [333, 500], // quotedblleft
	0x201d: [333, 500], // quotedblright
	0x2022: [350, 350], // bullet
	0x2013: [556, 556], // endash
	0x2014: [1000, 1000], // emdash
	0x02dc: [333, 333], // tilde
	0x2122: [1000, 1000], // trademark
	0x0161: [500, 556], // scaron
	0x203a: [333, 333], // guilsinglright
	0x0153: [944, 944], // oe
	0x017e: [500, 500], // zcaron
	0x0178: [667, 667], // Ydieresis
};

function tableWidth(code: number, bold: boolean): number | undefined {
	if (code >= 32 && code <= 126) return (bold ? BOLD_ASCII : REG_ASCII)[code - 32];
	if (code >= 160 && code <= 255) return (bold ? BOLD_LATIN1 : REG_LATIN1)[code - 160];
	const x = WIN_EXTRA[code];
	return x ? x[bold ? 1 : 0] : undefined;
}

/** Advance width of one character (a full code point) in 1/1000 em. */
export function charUnits(font: FontName, ch: string): number {
	const bold = font === 'Helvetica-Bold';
	const code = ch.codePointAt(0) ?? 32;
	const w = tableWidth(code, bold);
	if (w !== undefined) return w;
	if (code < 32 || (code >= 0x7f && code < 0xa0)) return 0; // controls
	if ((code >= 0x300 && code <= 0x36f) || code === 0x200b || code === 0x200c || code === 0x200d) return 0; // combining, zero-width
	if (code >= 0x2e80) return 1000; // CJK, emoji and other wide scripts
	const base = ch.normalize('NFD').codePointAt(0) ?? code;
	if (base !== code) {
		const bw = tableWidth(base, bold);
		if (bw !== undefined) return bw;
	}
	return bold ? 611 : 556;
}

const MAX_CACHE = 20000;
const caches: Record<FontName, Map<string, number>> = {
	Helvetica: new Map(),
	'Helvetica-Bold': new Map(),
	'Helvetica-Oblique': new Map(),
};

/**
 * Width of a string in 1/1000 em (sum of advances, no kerning). Cached per (font, string): the
 * result is size-independent, so one entry serves every size the layout solver tries.
 */
export function textUnits(font: FontName, text: string): number {
	const key: FontName = font === 'Helvetica-Oblique' ? 'Helvetica' : font;
	const cache = caches[key];
	const hit = cache.get(text);
	if (hit !== undefined) return hit;
	let u = 0;
	for (const ch of text) u += charUnits(key, ch);
	if (cache.size >= MAX_CACHE) cache.clear();
	cache.set(text, u);
	return u;
}

/** Width of `text` set in `font` at `sizePt` points, in mm. */
export function textWidth(font: FontName, sizePt: number, text: string): number {
	return (textUnits(font, text) * sizePt * PT) / 1000;
}
