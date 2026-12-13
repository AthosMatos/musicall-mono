/**
 * Plain node test (no jest): compile with tsc to CommonJS and run the output with node.
 * Throws (exit code 1) when any check fails. Sample SVG/HTML files go to $SHEET_LAYOUT_OUT
 * (default: <os tmpdir>/musicall-sheet-layout).
 */
import { parseSheet } from '../markup';
import { PT, textUnits, textWidth } from '../helvetica';
import { layout, normalizeSheetCfg, solveSheet, type SheetItem, type SheetResult } from '../sheetLayout';
import { renderSheetHtml, renderSheetSvg } from '../sheetSvg';

declare const require: (id: string) => any;
declare const process: { env: Record<string, string | undefined> };

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void): void {
	try {
		fn();
		passed++;
	} catch (e) {
		failed++;
		console.log(`  ✗ ${name}\n    ${e instanceof Error ? e.message : String(e)}`);
	}
}

function assert(cond: unknown, msg: string): void {
	if (!cond) throw new Error(msg);
}

function eq(actual: unknown, expected: unknown, msg: string): void {
	if (actual !== expected) throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function near(actual: number, expected: number, msg: string, tol = 0.01): void {
	if (!(Math.abs(actual - expected) <= tol)) throw new Error(`${msg}: expected ≈${expected}, got ${actual}`);
}

// ─── Samples ─────────────────────────────────────────────────────────────────

const SHORT = `[Verso]
[[C]]Canta comi[[G]]go
[[Am]]essa can[[F]]ção

[Refrão][[C-G-Am-F]]((dedilhado))
[[C]]Lá lá [[G]]lá`;

const LONG = `[Intro][[A5 D5 E5 (x3) ; A5 D5 E5 A5]]

[Verso 1][[Am-F-C-G]]
[[Am]]Quando a noite cai na [[F]]beira do caminho
[[C]]Eu me lembro do teu [[G]]riso tão sozinho
[[Am]]As estrelas vão con[[F]]tando cada passo
[[C]]E o silêncio vira [[G]]canto no compasso
[[Am]]Cada rua tem um [[F]]nome que eu não digo
[[C]]Cada esquina guarda um [[G]]sonho antigo

[Pré-refrão]
[[Dm]]Segura a minha [[E]]mão
[[Dm]]Que o mundo vai gi[[E]]rar

[Refrão][[C-G-Am-F]]((forte))
[[C]]Canta comigo essa can[[G]]ção
[[Am]]Bate no peito o cora[[F]]ção
[[C]]Ninguém segura a nossa [[G]]voz
[[Am]]O palco inteiro é [[F]]todo nós

[Verso 2]
[[Am]]Na janela do ôni[[F]]bus a cidade passa
[[C]]Uma luz amarela [[G]]na vidraça
[[Am]]O motorista canta [[F]]baixo uma moda
[[C]]E a saudade senta [[G]]junto e se acomoda
[[Am]]Eu carrego no bolso [[F]]um bilhete amassado
[[C]]Com teu nome escrito [[G]]meio apagado

[Pré-refrão]
[[Dm]]Segura a minha [[E]]mão
[[Dm]]Que o mundo vai gi[[E]]rar

[Refrão][[C-G-Am-F]]
[[C]]Canta comigo essa can[[G]]ção
[[Am]]Bate no peito o cora[[F]]ção
[[C]]Ninguém segura a nossa [[G]]voz
[[Am]]O palco inteiro é [[F]]todo nós

[Ponte]((só voz))
[[Dm]]E se o tempo [[Am]]parar
[[Dm]]A gente inventa um [[Am]]lugar
[[Bb]]Onde a estrada não a[[C]]caba
[[Bb]]E a canção nunca se [[E]]cala

[Solo]
[[Am]] [[F]] [[C]] [[G]] (x2)
[[*E]] [[*G]] [[*A]]

[Refrão]((x2))
[[C]]Canta comigo essa can[[G]]ção
[[Am]]Bate no peito o cora[[F]]ção
[[C]]Ninguém segura a nossa [[G]]voz
[[Am]]O palco inteiro é [[F]]todo nós

[Final][[Am-F-C-G (x4)]]
[[Am]]Fim da estrada, [[F]]fim do [[C]]show ((ritardando))`;

const OUT = process.env.SHEET_LAYOUT_OUT || `${require('os').tmpdir()}/musicall-sheet-layout`;

function write(name: string, content: string): void {
	const fs = require('fs');
	fs.mkdirSync(OUT, { recursive: true });
	fs.writeFileSync(`${OUT}/${name}`, content);
}

function ms(fn: () => void): number {
	const t0 = performance.now();
	fn();
	return performance.now() - t0;
}

function describe(r: SheetResult): string {
	return `${r.orientation} ${r.cols} col, ${r.size.toFixed(2)} pt, ${r.pages} page(s), wraps ${r.wraps}, splits ${r.splits}, ${r.layoutCalls} layout calls${r.warnings.length ? `, warnings: ${r.warnings.join(' | ')}` : ''}`;
}

function of<K extends SheetItem['kind']>(items: SheetItem[], kind: K): Extract<SheetItem, { kind: K }>[] {
	return items.filter((it): it is Extract<SheetItem, { kind: K }> => it.kind === kind);
}

/** Item width for bounds checks (0 for items without one). */
function widthOf(it: SheetItem): number {
	return 'w' in it ? it.w : 0;
}

interface Paged {
	items: SheetItem[];
	pages: number;
	cols: number;
	margin: number;
	paper: { W: number; H: number };
}

/** Every row item stays inside its column and on the page; nothing pokes above a column top. */
function checkBounds(r: Paged, msg: string): void {
	const { W, H } = r.paper;
	const cw = (W - 2 * r.margin - 6 * (r.cols - 1)) / r.cols;
	for (const it of r.items) {
		assert(it.page >= 0 && it.page < r.pages, `${msg}: page ${it.page} out of range`);
		assert(it.x >= -1e-6 && it.x + widthOf(it) <= W + 1e-6 && it.top >= -1e-6 && it.top <= H, `${msg}: ${it.kind} off page`);
		if (it.col < 0) continue;
		const left = r.margin + it.col * (cw + 6);
		assert(it.x >= left - 1e-6, `${msg}: ${it.kind} "${'text' in it ? it.text : ''}" left of its column`);
		assert(it.x + widthOf(it) <= left + cw + 1e-6, `${msg}: ${it.kind} "${'text' in it ? it.text : ''}" right of its column`);
		const bottom = 'h' in it ? it.top + it.h : it.top;
		assert(bottom <= H - r.margin + 1e-6, `${msg}: ${it.kind} below the bottom margin`);
		assert(it.top >= r.margin - 1e-6, `${msg}: ${it.kind} above the top margin`);
		if (it.kind === 'hook') assert(it.y1 >= r.margin - 1e-6 && it.y1 < it.y, `${msg}: hook vertical`);
		if (it.kind === 'chord') assert(it.baseline - it.size * PT * 0.72 >= r.margin - 1e-6, `${msg}: chord cap above the top margin`);
	}
}

/** Strip marks (chords, notes, single notes, repeats) on the same baseline never overlap. */
function checkNoMarkOverlap(items: SheetItem[], msg: string): void {
	const rows = new Map<string, { x: number; w: number; t: string }[]>();
	for (const it of items) {
		if (it.kind !== 'chord' && it.kind !== 'single' && it.kind !== 'repeat' && it.kind !== 'note') continue;
		const key = `${it.page}:${it.col}:${it.baseline.toFixed(3)}`;
		const row = rows.get(key) ?? [];
		row.push({ x: it.x, w: it.w, t: it.text });
		rows.set(key, row);
	}
	for (const row of rows.values()) {
		row.sort((a, b) => a.x - b.x);
		for (let i = 1; i < row.length; i++) assert(row[i].x >= row[i - 1].x + row[i - 1].w - 1e-6, `${msg}: "${row[i - 1].t}" overlaps "${row[i].t}"`);
	}
}

/** Tag balance of an XML string (no comments/CDATA in our output). */
function balanced(xml: string): boolean {
	const stack: string[] = [];
	const re = /<(\/?)([a-zA-Z][\w:-]*)[^<>]*?(\/?)>/g;
	let m: RegExpExecArray | null;
	let last = 0;
	while ((m = re.exec(xml)) !== null) {
		const between = xml.slice(last, m.index);
		if (/[<>]/.test(between) || /&(?!(amp|lt|gt|quot|apos);)/.test(between)) return false;
		last = re.lastIndex;
		if (m[1]) {
			if (stack.pop() !== m[2]) return false;
		} else if (!m[3]) stack.push(m[2]);
	}
	return stack.length === 0 && !/[<>]/.test(xml.slice(last));
}

// ─── Tests ───────────────────────────────────────────────────────────────────

test('Helvetica AFM widths', () => {
	eq(textUnits('Helvetica', 'A'), 667, 'A');
	eq(textUnits('Helvetica-Bold', 'A'), 722, 'bold A');
	eq(textUnits('Helvetica', 'ç'), 500, 'ç');
	eq(textUnits('Helvetica-Bold', 'ç'), 556, 'bold ç');
	eq(textUnits('Helvetica-Oblique', 'Afinação'), textUnits('Helvetica', 'Afinação'), 'oblique = regular');
	eq(textUnits('Helvetica', 'Afinação'), 667 + 278 + 222 + 556 + 556 + 500 + 556 + 556, 'Afinação');
	eq(textUnits('Helvetica-Bold', ' · '), 278 * 3, 'separator');
	eq(textUnits('Helvetica', '×'), 584, 'multiply');
	eq(textUnits('Helvetica', 'ẽ'), 556, 'NFD fallback');
	near(textWidth('Helvetica', 72, 'M'), 0.833 * 25.4, '72 pt M in mm', 1e-9);
	near(PT, 25.4 / 72, 'PT', 1e-12);
});

test('settings defaults and clamps', () => {
	const d = normalizeSheetCfg(undefined);
	eq(JSON.stringify(d), JSON.stringify({ paper: 'a4', ori: 'auto', cols: 0, pages: 1, margin: 8, size: null }), 'defaults');
	const c = normalizeSheetCfg({ margin: 99, size: 3, cols: 3, pages: 2, paper: 'letter', ori: 'landscape' });
	eq(c.margin, 30, 'margin max');
	eq(c.size, 8, 'size min');
	eq(c.cols, 3, 'cols');
	eq(c.pages, 2, 'pages');
});

let shortRes: SheetResult | null = null;
let longRes: SheetResult | null = null;

test('short song: one column, big font', () => {
	const sheet = parseSheet(SHORT);
	const t = ms(() => (shortRes = solveSheet(sheet, { title: 'Canta Comigo', tuningLabel: 'Padrão' })));
	const r = shortRes as unknown as SheetResult;
	console.log(`  short: ${describe(r)} in ${t.toFixed(1)} ms`);
	eq(r.pages, 1, 'pages');
	eq(r.cols, 1, 'cols');
	assert(r.size >= 30, `size ${r.size} should be ≥ 30 pt`);
	eq(r.warnings.length, 0, 'no warnings');
	assert(layout(sheet, 210, 297, 8, 1, 1, 30, { title: 'Canta Comigo' }) !== null, 'fits one portrait column at 30 pt');
	eq(of(r.items, 'title').length, 1, 'one title line');
	eq(of(r.items, 'tuning').length, 1, 'tuning box');
	checkBounds(r, 'short');
	checkNoMarkOverlap(r.items, 'short');
});

test('long song: several columns, smaller font, fast', () => {
	const sheet = parseSheet(LONG);
	let r: SheetResult | null = null;
	const cold = ms(() => (r = solveSheet(sheet, { title: 'Canção da Estrada', tuningLabel: 'Drop D · Capo 2' })));
	const warm = ms(() => (r = solveSheet(sheet, { title: 'Canção da Estrada', tuningLabel: 'Drop D · Capo 2' })));
	longRes = r;
	const res = r as unknown as SheetResult;
	console.log(`  long: ${describe(res)}; solve ${cold.toFixed(1)} ms cold, ${warm.toFixed(1)} ms warm`);
	assert(res.cols >= 2, `cols ${res.cols} should be ≥ 2`);
	assert(shortRes && res.size < shortRes.size, 'smaller than the short song');
	eq(res.pages, 1, 'pages');
	assert(res.layoutCalls <= 80, `layout calls ${res.layoutCalls}`);
	assert(cold < 1000, `solve took ${cold.toFixed(0)} ms`);
	checkBounds(res, 'long');
	checkNoMarkOverlap(res.items, 'long');
	// every section label has something under it in the same column (never alone at a column end)
	for (const l of of(res.items, 'label')) {
		const below = res.items.some((it) => it.page === l.page && it.col === l.col && it.kind !== 'bar' && it.top > l.top + 0.01);
		assert(below, `label "${l.text}" ends its column alone`);
	}
	// each section type with a bar gets one
	const bars = of(res.items, 'bar');
	for (const style of ['dots', 'line', 'double', 'block', 'dashed', 'zigzag', 'ticks'])
		assert(
			bars.some((b) => b.style === style),
			`bar style ${style}`,
		);
	assert(of(res.items, 'lyric').some((l) => l.font === 'Helvetica-Bold'), 'chorus lyrics bold');
	assert(of(res.items, 'lyric').some((l) => l.font === 'Helvetica-Oblique'), 'bridge lyrics italic');
	assert(of(res.items, 'single').length === 3, 'three single notes');
	assert(of(res.items, 'repeat').some((x) => x.text === '×2'), 'section repeat ×2');
});

test('chord-only intro with ; and (x3)', () => {
	const sheet = parseSheet('[Intro][[A5 D5 E5 (x3) ; A5 D5 E5 A5]]\n\n[Verso]\nla la la');
	const r = layout(sheet, 210, 297, 8, 1, 1, 30);
	assert(r, 'fits');
	const items = r!.items;
	const boxes = of(items, 'box');
	eq(boxes.length, 1, 'one box around both lines');
	const box = boxes[0];
	const chords = of(items, 'chord');
	eq(chords.map((c) => c.text).join(' '), 'A5 D5 E5 A5 D5 E5 A5', 'chords');
	const rep = of(items, 'repeat');
	eq(rep.length, 1, 'one repeat');
	eq(rep[0].text, '×3', 'repeat text');
	eq(of(items, 'hook').length, 1, 'one hook (variation)');
	eq(of(items, 'sep').length, 2 + 3, 'separators');
	for (const c of [...chords, ...rep]) {
		assert(c.x >= box.x && c.x + c.w <= box.x + box.w + 1e-6, `${c.text} inside the box horizontally`);
		assert(c.baseline > box.top && c.baseline < box.top + box.h, `${c.text} inside the box vertically`);
	}
	const label = of(items, 'label')[0];
	near(chords[0].baseline, chords[1].baseline, 'first line on one baseline');
	assert(chords[0].top === label.top, 'first line beside the label');
	assert(chords[3].baseline > chords[0].baseline, 'variation below');
	const ec = 30 * 0.65 * PT;
	near(chords[3].x - chords[0].x, ec * 1.4, 'variation indent');
	near(chords[3].baseline - chords[0].baseline, ec * 1.12, 'pitch under a label-row line', 0.02);
	const hook = of(items, 'hook')[0];
	near(hook.x, chords[0].x + ec * 0.6, 'hook x');
	near(hook.x2 - hook.x, ec * 0.75, 'hook length');
	eq(rep[0].x > chords[2].x, true, 'repeat after E5');

	// Narrow columns: everything goes under the label and wraps chord by chord; ×3 stays with E5.
	const narrow = layout(sheet, 210, 297, 8, 4, 1, 30);
	assert(narrow, 'fits narrow');
	const ni = narrow!.items;
	const nl = of(ni, 'label')[0];
	const nc = of(ni, 'chord');
	assert(nc[0].top > nl.top, 'under the label');
	assert(narrow!.wraps > 0, 'wrapped');
	const nr = of(ni, 'repeat')[0];
	const e5 = nc[2];
	assert(Math.abs(nr.top - e5.top) < 1e-6 && nr.x > e5.x, '×3 on the row of E5');
	eq(of(ni, 'box').length, 1, 'still one box');
	checkNoMarkOverlap(ni, 'narrow intro');
});

test('progression split across columns: one box per column', () => {
	const vars = Array.from({ length: 14 }, (_, i) => `Am F C G${i % 3 === 0 ? ' (x2)' : ''}`).join(' ; ');
	const sheet = parseSheet(`[Solo][[${vars}]]`);
	const r = layout(sheet, 210, 110, 8, 2, 1, 26);
	assert(r, 'fits');
	const boxes = of(r!.items, 'box');
	eq(boxes.length, 2, 'two boxes');
	eq(r!.splits, 1, 'one split');
	assert(boxes[0].col !== boxes[1].col, 'one per column');
	eq(of(r!.items, 'hook').length, 13, 'hooks');
	for (const b of boxes)
		for (const c of of(r!.items, 'chord').filter((x) => x.col === b.col)) assert(c.baseline > b.top && c.baseline < b.top + b.h, `${c.text} in its column box`);
	checkBounds({ ...r!, margin: 8, paper: { W: 210, H: 110 } }, 'split box');
	checkNoMarkOverlap(r!.items, 'split box');
});

test('header with progression and note', () => {
	const sheet = parseSheet('[Refrão][[C-G-Am-F]]((dedilhado))\n[[C]]Lá lá [[G]]lá');
	const r = layout(sheet, 210, 297, 8, 1, 1, 24);
	assert(r, 'fits');
	const items = r!.items;
	const label = of(items, 'label')[0];
	eq(label.style, 'fill', 'chorus label white on black');
	const note = of(items, 'note')[0];
	eq(note.text, 'dedilhado', 'note text');
	eq(note.top, label.top, 'note on the label row');
	const box = of(items, 'box')[0];
	assert(note.x >= box.x + box.w, 'note after the box');
	const prog = of(items, 'chord').filter((c) => c.top === label.top);
	eq(prog.map((c) => c.text).join(' '), 'C G Am F', 'progression beside the label');
	assert(prog[0].x > label.x + label.w, 'after the label');
	near(prog[0].x, label.x + label.w + 24 * 0.85 * PT * 0.9, 'at labelWidth + label em × 0.9');
	assert(of(items, 'lyric').every((l) => l.font === 'Helvetica-Bold'), 'chorus lyrics bold');

	// Narrow: progression under the label; the note still fits after the label.
	const n2 = layout(sheet, 210, 297, 8, 3, 1, 20);
	assert(n2, 'fits 3 cols');
	const l2 = of(n2!.items, 'label')[0];
	const note2 = of(n2!.items, 'note')[0];
	const c2 = of(n2!.items, 'chord');
	assert(c2[0].top > l2.top, 'progression under the label');
	eq(note2.top, l2.top, 'note after the label');
	assert(note2.x >= l2.x + l2.w, 'note right of the label');

	// Very narrow: the note gets its own row.
	const n3 = layout(sheet, 210, 297, 8, 4, 1, 26);
	assert(n3, 'fits 4 cols');
	const l3 = of(n3!.items, 'label')[0];
	const note3 = of(n3!.items, 'note')[0];
	assert(note3.top > l3.top, 'note on its own row');
	assert(note3.top > Math.max(...of(n3!.items, 'chord').filter((c) => c.top < note3.top).map((c) => c.baseline)), 'note after the box');
});

test('chords before, after and inside words', () => {
	const sheet = parseSheet('[Verso]\n[[C]]Canta comi[[G]]go fim[[D]] e [[Em]] mais [[A]][[B]]xy ((pausa)) [[F]]fim');
	const r = layout(sheet, 210, 297, 8, 1, 1, 20);
	assert(r, 'fits');
	const items = r!.items;
	const lyric = (t: string, k = 0) => of(items, 'lyric').filter((l) => l.text === t)[k];
	const chord = (t: string) => of(items, 'chord').find((c) => c.text === t)!;
	near(chord('C').x, lyric('Canta').x, 'C before Canta');
	near(chord('G').x, lyric('comigo').x + textWidth('Helvetica', 20, 'comi'), 'G inside comigo');
	near(chord('D').x, lyric('fim').x, 'D closes fim (sits on the word)');
	assert(lyric('mais').x >= chord('Em').x + chord('Em').w, 'standalone Em takes its own width');
	const ec = 20 * 0.65 * PT;
	assert(chord('B').x >= chord('A').x + chord('A').w + ec * 0.4 - 1e-6, 'B pushed right of A by the min gap');
	assert(lyric('fim', 1).x >= chord('B').x + chord('B').w, 'word after xy starts after its chords');
	const pausa = of(items, 'note').find((n) => n.text === 'pausa')!;
	assert(pausa, 'free-standing note');
	assert(chord('F').x >= pausa.x + pausa.w, 'free-standing note has width: F does not overlap it');
	eq(chord('C').baseline, chord('G').baseline, 'one chord strip');
	const lyricBl = lyric('Canta').baseline;
	const top = lyric('Canta').top;
	near(lyricBl, top + ec * 1.15 + 20 * PT * 0.9, 'lyric baseline = top + strip + e(s)×0.9');
	near(chord('C').baseline, top + ec * 1.15 * 0.8, 'chord baseline = top + strip×0.8');
	checkNoMarkOverlap(items, 'inline');
});

test('wrapped lyric rows are indented and counted', () => {
	const sheet = parseSheet('[Verso]\n[[Am]]uma linha bem comprida que certamente não cabe numa coluna estreita de jeito nenhum');
	const r = layout(sheet, 210, 297, 8, 2, 1, 30);
	assert(r, 'fits');
	const words = of(r!.items, 'lyric');
	const rowsTop = [...new Set(words.map((w) => w.top))];
	assert(rowsTop.length > 1, 'wrapped');
	eq(r!.wraps, rowsTop.length - 1, 'one wrap per continuation row');
	const first = words.filter((w) => w.top === rowsTop[0])[0];
	const second = words.filter((w) => w.top === rowsTop[1])[0];
	near(second.x - first.x, 30 * PT * 0.9, 'continuation indent');
});

test('word wider than the column → null', () => {
	const sheet = parseSheet('[Verso]\nPneumoultramicroscopicossilicovulcanoconiótico');
	eq(layout(sheet, 210, 297, 8, 4, 1, 60), null, 'too wide');
});

test('forced size needing extra sheets', () => {
	const sheet = parseSheet(LONG);
	let r: SheetResult | null = null;
	const t = ms(() => (r = solveSheet(sheet, { title: 'Canção da Estrada', cfg: { size: 40, pages: 1 } })));
	const res = r as unknown as SheetResult;
	console.log(`  forced 40 pt: ${describe(res)} in ${t.toFixed(1)} ms`);
	eq(res.size, 40, 'size kept');
	assert(res.pages > 1, 'more than one sheet');
	assert(res.warnings.includes(`precisou de ${res.pages} folhas`), 'warning');
	assert(of(res.items, 'title').every((x) => x.page === 0), 'title on page 1 only');
	checkBounds(res, 'forced');
	write('forced-40pt.html', renderSheetHtml(res));
});

test('auto size warns when the font is small', () => {
	const sheet = parseSheet(LONG + '\n\n' + LONG.replace('[Intro]', '[Intro 2]'));
	const r = solveSheet(sheet, { title: 'Longa', cfg: { cols: 1, ori: 'portrait' } });
	console.log(`  very long, 1 col forced: ${describe(r)}`);
	assert(r.warnings.includes('fonte pequena para o palco'), 'small font warning');
});

test('não coube', () => {
	const sheet = parseSheet(`[Verso]\n${'M'.repeat(60)}`);
	const r = solveSheet(sheet, { cfg: { size: 120, cols: 1 } });
	eq(r.items.length, 0, 'no items');
	eq(r.warnings.join(), 'não coube', 'warning');
});

test('SVG and HTML', () => {
	const sheet = parseSheet(SHORT);
	const r = solveSheet(sheet, { title: "Rock & Roll <ao vivo> d'água", tuningLabel: 'Meio tom abaixo' });
	const svg = renderSheetSvg(r, 0);
	assert(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), 'svg root');
	assert(svg.includes(`viewBox="0 0 ${r.paper.W} ${r.paper.H}"`), 'viewBox in mm');
	assert(svg.includes(`width="${r.paper.W}mm"`), 'width in mm');
	assert(svg.includes('Rock &amp; Roll &lt;ao vivo&gt;') && svg.includes("d'água"), 'escaped title');
	assert(svg.includes('font-family="Helvetica, Arial, sans-serif"'), 'font family');
	assert(svg.includes('fill="#fff"'), 'white background');
	assert(balanced(svg), 'balanced tags');
	const html = renderSheetHtml(r);
	assert(html.includes(`@page { size: A4 ${r.orientation}; margin: 0 }`), '@page');
	eq(html.split('<svg').length - 1, r.pages, 'one svg per page');
	assert(balanced(html.replace(/^<!DOCTYPE html>/, '').replace(/<meta[^>]*>/g, '')), 'html balanced');

	const letter = solveSheet(sheet, { title: 'x', cfg: { paper: 'letter', ori: 'landscape' } });
	eq(letter.paper.W, 279.4, 'letter landscape width');
	assert(renderSheetHtml(letter).includes('@page { size: letter landscape; margin: 0 }'), 'letter @page');

	if (shortRes) write('short.svg', renderSheetSvg(shortRes, 0));
	if (shortRes) write('short.html', renderSheetHtml(shortRes));
	if (longRes) {
		for (let p = 0; p < longRes.pages; p++) {
			const s = renderSheetSvg(longRes, p);
			assert(balanced(s), `long page ${p + 1} balanced`);
			assert(s.includes('Canção da Estrada') || p > 0, 'long title');
			write(`long-p${p + 1}.svg`, s);
		}
		write('long.html', renderSheetHtml(longRes));
	}
	console.log(`  samples written to ${OUT}`);
});

console.log(`sheetLayout: ${passed} passed, ${failed} failed`);
if (failed) throw new Error(`sheetLayout: ${failed} test(s) failed`);
