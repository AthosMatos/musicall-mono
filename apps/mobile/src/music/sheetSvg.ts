/**
 * Draws a solved stage sheet (sheetLayout.ts) as SVG, one <svg> per page in mm. The app shows the
 * SVG on screen (react-native-svg SvgXml) and prints the same SVG through expo-print's HTML.
 *
 * Every mark goes through a small Pen (text, line, rect, ellipse), so another backend (a native PDF
 * writer, a canvas) only has to implement those four calls; drawSheetPage stays the same.
 */
import { PT, type FontName } from './helvetica';
import type { BarItem, LabelItem, SheetItem, SheetResult } from './sheetLayout';

// ─── Pen ─────────────────────────────────────────────────────────────────────

export type Ink = 'black' | 'white';

export interface PenText {
	font: FontName;
	/** Size in pt. */
	size: number;
	fill?: Ink;
	anchor?: 'start' | 'middle';
}

export interface PenLine {
	/** Stroke width in mm. */
	width: number;
	dash?: number[];
}

export interface PenShape {
	/** Fill ink, or none. */
	fill?: Ink | null;
	/** Outline (black). Default: true when there is no fill. */
	stroke?: boolean;
	/** Outline width in mm (default 0.4 for rects, 0.35 for ellipses). */
	strokeWidth?: number;
	dash?: number[];
}

/** All coordinates in mm from the page's top-left corner; text y is the baseline. */
export interface Pen {
	text(x: number, y: number, text: string, o: PenText): void;
	line(x1: number, y1: number, x2: number, y2: number, o: PenLine): void;
	rect(x: number, y: number, w: number, h: number, o?: PenShape): void;
	ellipse(cx: number, cy: number, rx: number, ry: number, o?: PenShape): void;
}

export const RECT_STROKE = 0.4;
export const ELLIPSE_STROKE = 0.35;
const HOOK_STROKE = 0.45;

// ─── Drawing (backend-independent) ───────────────────────────────────────────

const REG: FontName = 'Helvetica';
const BOLD: FontName = 'Helvetica-Bold';
const OBL: FontName = 'Helvetica-Oblique';

function drawBar(pen: Pen, b: BarItem): void {
	const dw = b.w * 0.5;
	const cx = b.x + dw / 2;
	const y1 = b.top;
	const y2 = b.top + b.h;
	if (b.h <= 0) return;
	switch (b.style) {
		case 'line':
			pen.line(cx, y1, cx, y2, { width: 0.5 });
			break;
		case 'double': {
			const off = Math.max(0.45, dw * 0.25);
			pen.line(cx - off, y1, cx - off, y2, { width: 0.35 });
			pen.line(cx + off, y1, cx + off, y2, { width: 0.35 });
			break;
		}
		case 'block':
			pen.rect(b.x, y1, dw, b.h, { fill: 'black', stroke: false });
			break;
		case 'dashed':
			pen.line(cx, y1, cx, y2, { width: Math.max(0.8, dw * 0.45), dash: [Math.max(1.6, b.w * 0.6), Math.max(1.1, b.w * 0.4)] });
			break;
		case 'dots': {
			const r = Math.max(0.35, dw * 0.22);
			const step = Math.max(1.4, r * 3.4);
			for (let y = y1 + r; y <= y2 - r + 1e-6; y += step) pen.ellipse(cx, y, r, r, { fill: 'black', stroke: false });
			break;
		}
		case 'zigzag': {
			const step = Math.max(1.4, dw * 0.8);
			const xa = b.x + dw * 0.1;
			const xb = b.x + dw * 0.9;
			let left = true;
			for (let y = y1; y < y2 - 1e-6; y += step) {
				const ny = Math.min(y2, y + step);
				pen.line(left ? xa : xb, y, left ? xb : xa, ny, { width: 0.4 });
				left = !left;
			}
			break;
		}
		case 'ticks': {
			const step = Math.max(1.6, dw * 0.7);
			for (let y = y1 + 0.3; y <= y2 + 1e-6; y += step) pen.line(b.x, y, b.x + dw, y, { width: 0.45 });
			break;
		}
		case 'none':
			break;
	}
}

function drawLabel(pen: Pen, l: LabelItem): void {
	let ink: Ink = 'black';
	switch (l.style) {
		case 'fill':
			pen.rect(l.x, l.tagTop, l.w, l.h, { fill: 'black', stroke: false });
			ink = 'white';
			break;
		case 'box':
			pen.rect(l.x, l.tagTop, l.w, l.h);
			break;
		case 'dashedBox':
			pen.rect(l.x, l.tagTop, l.w, l.h, { dash: [Math.max(0.8, l.h * 0.16), Math.max(0.5, l.h * 0.1)] });
			break;
		case 'doubleBox':
			pen.rect(l.x, l.tagTop, l.w, l.h);
			pen.rect(l.x + l.inset, l.tagTop + l.inset, l.w - 2 * l.inset, l.h - 2 * l.inset);
			break;
		case 'underline':
		case 'overline':
			if (l.rule > 0) pen.line(l.textX, l.ruleY, l.textX + l.textW, l.ruleY, { width: l.rule });
			break;
	}
	pen.text(l.textX, l.baseline, l.text, { font: BOLD, size: l.size, fill: ink });
}

function drawItem(pen: Pen, it: SheetItem): void {
	switch (it.kind) {
		case 'bar':
			drawBar(pen, it);
			break;
		case 'box':
			pen.rect(it.x, it.top, it.w, it.h);
			break;
		case 'title':
			pen.text(it.x, it.baseline, it.text, { font: BOLD, size: it.size });
			break;
		case 'tuning':
			pen.rect(it.x, it.top, it.w, it.h);
			pen.text(it.keyX, it.baseline, it.key, { font: REG, size: it.size });
			pen.text(it.valueX, it.baseline, it.value, { font: BOLD, size: it.size });
			break;
		case 'label':
			drawLabel(pen, it);
			break;
		case 'lyric':
			pen.text(it.x, it.baseline, it.text, { font: it.font, size: it.size });
			break;
		case 'chord':
			pen.text(it.x, it.baseline, it.text, { font: BOLD, size: it.size });
			break;
		case 'note':
			pen.text(it.x, it.baseline, it.text, { font: OBL, size: it.size });
			break;
		case 'single':
			pen.ellipse(it.cx, it.cy, it.rx, it.ry);
			pen.text(it.cx, it.baseline, it.text, { font: REG, size: it.size, anchor: 'middle' });
			break;
		case 'repeat':
			pen.rect(it.x, it.y, it.w, it.h, { fill: 'black', stroke: false });
			pen.text(it.x + it.w / 2, it.baseline, it.text, { font: BOLD, size: it.size, fill: 'white', anchor: 'middle' });
			break;
		case 'sep':
			pen.text(it.x + it.w / 2, it.baseline, '·', { font: BOLD, size: it.size, anchor: 'middle' });
			break;
		case 'hook': {
			const half = HOOK_STROKE / 2;
			pen.line(it.x, it.y1, it.x, it.y + half, { width: HOOK_STROKE });
			pen.line(it.x - half, it.y, it.x2, it.y, { width: HOOK_STROKE });
			break;
		}
	}
}

/** Draws one page (white background, then items in order) with any Pen. */
export function drawSheetPage(result: SheetResult, pageIndex: number, pen: Pen): void {
	pen.rect(0, 0, result.paper.W, result.paper.H, { fill: 'white', stroke: false });
	for (const it of result.items) if (it.page === pageIndex) drawItem(pen, it);
}

// ─── SVG backend ─────────────────────────────────────────────────────────────

const FONT_FAMILY = 'Helvetica, Arial, sans-serif';

/** mm with 2 decimals (0.01 mm), no trailing zeros. */
function n2(x: number): string {
	const r = Math.round(x * 100) / 100;
	return String(r === 0 ? 0 : r);
}

function n3(x: number): string {
	const r = Math.round(x * 1000) / 1000;
	return String(r === 0 ? 0 : r);
}

/** Escapes & < > " (apostrophes stay literal: valid in text and in double-quoted attributes). */
export function escapeXml(s: string): string {
	return s.replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));
}

function inkHex(ink: Ink): string {
	return ink === 'white' ? '#fff' : '#000';
}

function shapeAttrs(o: PenShape | undefined, defStroke: number): string {
	const fill = o?.fill ?? null;
	const stroke = o?.stroke ?? fill === null;
	let s = ` fill="${fill ? inkHex(fill) : 'none'}"`;
	if (stroke) {
		s += ` stroke="#000" stroke-width="${n2(o?.strokeWidth ?? defStroke)}"`;
		if (o?.dash?.length) s += ` stroke-dasharray="${o.dash.map(n2).join(' ')}"`;
	}
	return s;
}

/** A Pen that collects SVG elements; join `parts` inside an <svg>. */
export function createSvgPen(): Pen & { parts: string[] } {
	const parts: string[] = [];
	return {
		parts,
		text(x, y, text, o) {
			let a = `<text x="${n2(x)}" y="${n2(y)}" font-family="${FONT_FAMILY}" font-size="${n3(o.size * PT)}"`;
			if (o.font === 'Helvetica-Bold') a += ' font-weight="bold"';
			if (o.font === 'Helvetica-Oblique') a += ' font-style="italic"';
			a += ` fill="${inkHex(o.fill ?? 'black')}"`;
			if (o.anchor === 'middle') a += ' text-anchor="middle"';
			parts.push(`${a}>${escapeXml(text)}</text>`);
		},
		line(x1, y1, x2, y2, o) {
			let a = `<line x1="${n2(x1)}" y1="${n2(y1)}" x2="${n2(x2)}" y2="${n2(y2)}" stroke="#000" stroke-width="${n2(o.width)}"`;
			if (o.dash?.length) a += ` stroke-dasharray="${o.dash.map(n2).join(' ')}"`;
			parts.push(`${a}/>`);
		},
		rect(x, y, w, h, o) {
			parts.push(`<rect x="${n2(x)}" y="${n2(y)}" width="${n2(Math.max(0, w))}" height="${n2(Math.max(0, h))}"${shapeAttrs(o, RECT_STROKE)}/>`);
		},
		ellipse(cx, cy, rx, ry, o) {
			parts.push(`<ellipse cx="${n2(cx)}" cy="${n2(cy)}" rx="${n2(rx)}" ry="${n2(ry)}"${shapeAttrs(o, ELLIPSE_STROKE)}/>`);
		},
	};
}

/** One page as a standalone SVG: viewBox in mm, width/height in mm, white background. */
export function renderSheetSvg(result: SheetResult, pageIndex: number): string {
	const { W, H } = result.paper;
	const pen = createSvgPen();
	drawSheetPage(result, pageIndex, pen);
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(W)}mm" height="${n2(H)}mm" viewBox="0 0 ${n2(W)} ${n2(H)}">${pen.parts.join('')}</svg>`;
}

/** A full HTML document for expo-print: one page per SVG, no page margins. */
export function renderSheetHtml(result: SheetResult): string {
	const { W, H, name } = result.paper;
	const size = `${name === 'letter' ? 'letter' : 'A4'} ${result.orientation}`;
	const pages: string[] = [];
	for (let i = 0; i < Math.max(1, result.pages); i++) pages.push(`<div class="page">${renderSheetSvg(result, i)}</div>`);
	return [
		'<!DOCTYPE html>',
		'<html><head><meta charset="utf-8">',
		'<meta name="viewport" content="width=device-width, initial-scale=1">',
		`<title>${escapeXml(result.title || 'Letra')}</title>`,
		'<style>',
		`@page { size: ${size}; margin: 0 }`,
		'html, body { margin: 0; padding: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }',
		`.page { width: ${n2(W)}mm; height: ${n2(H)}mm; overflow: hidden; page-break-after: always; break-after: page; }`,
		'.page:last-child { page-break-after: auto; break-after: auto; }',
		`.page svg { display: block; width: ${n2(W)}mm; height: ${n2(H)}mm; }`,
		'</style></head><body>',
		pages.join('\n'),
		'</body></html>',
	].join('\n');
}
