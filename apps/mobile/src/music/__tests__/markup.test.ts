/**
 * Plain node test (no jest): compile with tsc to CommonJS and run the output with node.
 * Throws (exit code 1) when any check fails.
 */
import {
	addNote,
	chordsInOrder,
	cleanText,
	detectSectionType,
	joinNotes,
	moveChord,
	offsetToRef,
	parseProg,
	parseSheet,
	plainLines,
	plainText,
	rangeToRefs,
	refToOffsets,
	removeNote,
	replaceChordInSection,
	sectionTypeLabel,
	SECTION_TYPES,
	serializeSheet,
	setChord,
	setRepeat,
	setSectionType,
	splitSectionAt,
	type LyricLine,
	type Sheet,
} from '../markup';

// ─── tiny harness ────────────────────────────────────────────────────────────

let passed = 0;
const failures: string[] = [];

function test(name: string, fn: () => void): void {
	try {
		fn();
		passed++;
	} catch (e) {
		failures.push(`✗ ${name}\n    ${(e as Error).message}`);
	}
}

function assert(cond: unknown, msg: string): void {
	if (!cond) throw new Error(msg);
}

function deepEq(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
	const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
	if (ka.length !== kb.length) return false;
	return ka.every((k) => deepEq((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

function eq(actual: unknown, expected: unknown, msg: string): void {
	if (!deepEq(actual, expected)) throw new Error(`${msg}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`);
}

function withoutSrc(sheet: Sheet): Sheet {
	return JSON.parse(JSON.stringify(sheet, (k, v) => (k === 'src' ? undefined : v)));
}

/** parse(serialize(sheet)) gives the same model (ignoring src). */
function assertStable(sheet: Sheet, msg: string): void {
	eq(withoutSrc(parseSheet(serializeSheet(sheet))), withoutSrc(sheet), `${msg}: unstable after serialize → parse`);
	eq(withoutSrc(parseSheet(serializeSheet(sheet, { canonical: true }))), withoutSrc(sheet), `${msg}: unstable in canonical form`);
}

function lyric(sheet: Sheet, s: number, l: number): LyricLine {
	const line = sheet.sections[s].lines[l];
	if (line.kind !== 'lyric') throw new Error(`section ${s} line ${l} is ${line.kind}, not lyric`);
	return line;
}

/** Line `l` of section `s` as serialized text. */
function lineText(sheet: Sheet, s: number, l: number): string {
	return serializeSheet({ sections: [{ ...sheet.sections[s], headerless: true, type: 'other', prog: [], notes: [], repeat: 1, lines: [sheet.sections[s].lines[l]] }] });
}

// ─── fixtures ────────────────────────────────────────────────────────────────

const SAMPLE = [
	'[Intro][[A5 D5 E5 (x3) ; A5 D5 E5 A5]]',
	'',
	'[Verse 1]',
	'[[Em]]First line of the song',
	'Second wo[[D]]rd here',
	'Some word [[G]] word ((pause))',
	'',
	'[Refrão][[C-G-Am-F]]((picked))',
	'[[C]]Canta comi[[G]]go',
	'[[Am]]Agora [[F]]sim',
	'[[Em]] [[C]] [[G]]',
	'',
	'[Pré-refrão]',
	'Vai [[D]]subir',
].join('\n');

const PLAIN = ['[Verso 1]', 'Linha um', 'Linha dois', '', 'Linha três', '', '[Refrão]', 'Ô ô ô, canta', 'Mais uma vez'].join('\n');

// ─── parse / serialize ───────────────────────────────────────────────────────

test('round trip: sample song is reproduced exactly', () => {
	eq(serializeSheet(parseSheet(SAMPLE)), SAMPLE, 'serialize(parse(sample))');
});

test('round trip: canonical form is idempotent and keeps the model', () => {
	const sheet = parseSheet(SAMPLE);
	const canon = serializeSheet(sheet, { canonical: true });
	eq(withoutSrc(parseSheet(canon)), withoutSrc(sheet), 'parse(canonical) model');
	eq(serializeSheet(parseSheet(canon)), canon, 'canonical text round trip');
	assert(canon.startsWith('[Intro][[A5-D5-E5 (x3) ; A5-D5-E5-A5]]\n'), `canonical intro header: ${canon.split('\n')[0]}`);
	assert(canon.includes('\n[Refrão][[C-G-Am-F]]((picked))\n'), 'canonical chorus header');
	assert(canon.includes('\n[[Em-C-G]]\n'), 'canonical progression line');
});

test('sections: types, labels, header progression and notes', () => {
	const s = parseSheet(SAMPLE).sections;
	eq(
		s.map((x) => [x.type, x.label, x.headerless]),
		[
			['intro', 'Intro', false],
			['verse', 'Verse 1', false],
			['chorus', 'Refrão', false],
			['pre', 'Pré-refrão', false],
		],
		'section list',
	);
	eq(s[0].prog, [['A5', 'D5', 'E5', '(x3)'], ['A5', 'D5', 'E5', 'A5']], 'intro progression with repeat and variation');
	eq(s[0].lines, [{ kind: 'blank' }], 'intro body');
	eq(s[2].prog, [['C', 'G', 'Am', 'F']], 'chorus header progression');
	eq(s[2].notes, ['picked'], 'chorus header note');
	eq(s[2].lines[2], { kind: 'progression', prog: [['Em', 'C', 'G']], src: '[[Em]] [[C]] [[G]]' }, 'boxed progression line');
});

test('inline chords: [[Em]]First, wo[[D]]rd, word [[G]] word, ((pause))', () => {
	const sheet = parseSheet(SAMPLE);
	eq(lyric(sheet, 1, 0).words[0], { text: 'First', chords: [{ at: 0, chord: 'Em' }], notes: [] }, 'chord before a word');
	eq(lyric(sheet, 1, 1).words[1], { text: 'word', chords: [{ at: 2, chord: 'D' }], notes: [] }, 'chord inside a word');
	const w = lyric(sheet, 1, 2).words;
	eq(
		w.map((x) => x.text),
		['Some', 'word', '', 'word', ''],
		'standalone chord and note are empty words',
	);
	eq(w[2].chords, [{ at: 0, chord: 'G' }], 'standalone chord');
	eq(w[4].notes, [{ at: 0, text: 'pause' }], 'standalone note');
	eq(lyric(sheet, 2, 0).words[1].chords, [{ at: 4, chord: 'G' }], 'comi[[G]]go');
});

test('inline attachment rules for non-canonical input', () => {
	const words = (line: string) => lyric(parseSheet(line), 0, 0).words;
	eq(words('word[[G]] next')[0].chords, [{ at: 0, chord: 'G' }], 'word[[G]] attaches to the word at 0');
	eq(words('[[G]][[D]]word')[0].chords, [{ at: 0, chord: 'G' }, { at: 0, chord: 'D' }], 'two chords on one letter');
	eq(words('((soft))word')[0], { text: 'word', chords: [], notes: [{ at: 0, text: 'soft' }] }, 'note before a word');
	eq(words('word((soft))')[0].notes, [{ at: 0, text: 'soft' }], 'note closing a word');
	eq(words('wo[[D]]rd[[G]]')[0].chords, [{ at: 0, chord: 'G' }, { at: 2, chord: 'D' }], 'marks sorted by position');
	const sheet = parseSheet('word[[G]] next');
	eq(serializeSheet(sheet), 'word[[G]] next', 'source kept when unchanged');
	eq(serializeSheet(sheet, { canonical: true }), '[[G]]word next', 'canonical puts the chord before its letter');
});

test('blank lines: new headerless block of the same type; leading blank after a header stays', () => {
	const sheet = parseSheet(PLAIN);
	eq(
		sheet.sections.map((s) => [s.type, s.label, s.headerless, s.lines.length]),
		[
			['verse', 'Verso 1', false, 3],
			['verse', null, true, 2],
			['chorus', 'Refrão', false, 2],
		],
		'blocks',
	);
	eq(serializeSheet(sheet), PLAIN, 'plain lyrics round trip');
	const lead = parseSheet('[Refrão]\n\nLinha');
	eq(lead.sections.length, 1, 'header + blank + lyrics is one block');
	eq(lead.sections[0].lines.map((l) => l.kind), ['blank', 'lyric'], 'leading blank kept in the block');
	eq(serializeSheet(lead), '[Refrão]\n\nLinha', 'leading blank round trip');
});

test('plain lyrics without any marker', () => {
	const text = 'Primeira linha\nSegunda linha\n\nTerceira';
	const sheet = parseSheet(text);
	eq(sheet.sections.map((s) => [s.type, s.label, s.headerless]), [['other', null, true], ['other', null, true]], 'blocks');
	eq(serializeSheet(sheet), text, 'round trip');
	eq(plainText(sheet), text, 'plain text');
	eq(chordsInOrder(sheet.sections[0]), [], 'no chords');
});

test('document edges: CRLF, trailing spaces and outer blank lines are normalized', () => {
	eq(serializeSheet(parseSheet('\n\n[Intro]\r\nLinha   \r\n\r\n')), '[Intro]\nLinha', 'normalized');
	eq(parseSheet('').sections, [], 'empty document');
});

// ─── section types ───────────────────────────────────────────────────────────

test('section type detection (incl. Pré-refrão vs Refrão)', () => {
	const cases: [string, string][] = [
		['Intro', 'intro'],
		['Introdução', 'intro'],
		['Pré-refrão', 'pre'],
		['PRÉ-REFRÃO', 'pre'],
		['Pre-Chorus', 'pre'],
		['Prechorus', 'pre'],
		['Refrão', 'chorus'],
		['Refrão 2', 'chorus'],
		['Chorus', 'chorus'],
		['Verse 1', 'verse'],
		['Verso', 'verse'],
		['2º Verso', 'verse'],
		['Bridge', 'bridge'],
		['Ponte', 'bridge'],
		['Solo de guitarra', 'solo'],
		['Outro', 'outro'],
		['Final', 'outro'],
		['Interlúdio', 'other'],
		['Interpretação', 'other'],
		['Coda', 'other'],
	];
	for (const [label, type] of cases) eq(detectSectionType(label), type, `detectSectionType(${label})`);
	eq(parseSheet('[Pre\u0301-refra\u0303o]\nx').sections[0].type, 'pre', 'decomposed accents (NFC)');
});

test('PT-BR type labels map back to their type', () => {
	eq(
		SECTION_TYPES.map(sectionTypeLabel),
		['Intro', 'Pré-refrão', 'Refrão', 'Verso', 'Ponte', 'Solo', 'Final', 'Seção'],
		'labels',
	);
	for (const t of SECTION_TYPES) eq(detectSectionType(sectionTypeLabel(t)), t, `label of ${t}`);
});

// ─── progressions ────────────────────────────────────────────────────────────

test('progression tokens: repeats, single notes, separators, variations', () => {
	for (const v of ['A (x3)', 'A (x 3)', 'A (X3)', 'A x3', 'A (×3)', 'A 3x', 'A(x3)']) eq(parseProg(v), [['A', '(x3)']], `repeat form "${v}"`);
	eq(parseProg('Am-F, C | G'), [['Am', 'F', 'C', 'G']], 'separators');
	eq(parseProg('Am *G C ; F G'), [['Am', '*G', 'C'], ['F', 'G']], 'single note and variation');
	eq(parseProg('[[Em]] [[C]] ((x)) ;'), [['Em', 'C']], 'brackets and notes dropped, empty variation dropped');
	const sheet = parseSheet('[Intro][[Am *G C (x2)]]\n[[F]] [[G]] ; [[E]] x2');
	eq(sheet.sections[0].lines[0], { kind: 'progression', prog: [['F', 'G'], ['E', '(x2)']], src: '[[F]] [[G]] ; [[E]] x2' }, 'progression line with ; and x2');
	eq(chordsInOrder(sheet.sections[0]), ['Am', 'C', 'F', 'G', 'E'], 'chordsInOrder skips *G and (xN)');
	eq(chordsInOrder(sheet.sections[0], { expandRepeats: true }), ['Am', 'C', 'Am', 'C', 'F', 'G', 'E', 'E'], 'expandRepeats');
});

test('header repeat and notes', () => {
	for (const h of ['[Refrão] (x2)', '[Refrão]((x2))', '[Refrão] 2x', '[Refrão] x2']) {
		const sheet = parseSheet(`${h}\nLá lá`);
		eq([sheet.sections[0].label, sheet.sections[0].repeat, sheet.sections[0].notes], ['Refrão', 2, []], `header "${h}"`);
		eq(serializeSheet(sheet), `${h}\nLá lá`, `round trip "${h}"`);
	}
	const solo = parseSheet('[Solo]((guitarra)) ((lento))').sections[0];
	eq(solo.notes, ['guitarra', 'lento'], 'several notes');
	eq(joinNotes(solo.notes), 'guitarra · lento', 'notes joined');
	eq(parseSheet('[Refrão] Canta').sections[0].headerless, true, 'header with trailing text is a lyric line');
});

test('chordsInOrder: inline chords in reading order, header progression when there are none', () => {
	const s = parseSheet(SAMPLE).sections;
	eq(chordsInOrder(s[0]), ['A5', 'D5', 'E5', 'A5', 'D5', 'E5', 'A5'], 'intro (header only)');
	eq(chordsInOrder(s[0], { expandRepeats: true }).length, 13, 'intro expanded (3×3 + 4)');
	eq(chordsInOrder(s[1]), ['Em', 'D', 'G'], 'verse inline');
	eq(chordsInOrder(s[2]), ['C', 'G', 'Am', 'F', 'Em', 'C', 'G'], 'chorus inline + boxed line, header skipped');
	eq(chordsInOrder(parseSheet('[Verso][[Am-F]]\nsem acordes').sections[0]), ['Am', 'F'], 'header when no inline chords');
});

// ─── cleanup ─────────────────────────────────────────────────────────────────

test('cleanText', () => {
	eq(cleanText('Ol\u200bá\u200c\u200d\u2060\ufeff mun\u00addo'), 'Olá mundo', 'zero-width and soft hyphen removed');
	eq(cleanText('a\u00a0b\tc\u2009d'), 'a b c d', 'odd spaces');
	eq(cleanText('\u201caspas\u201d e \u2018simples\u2019'), '"aspas" e \'simples\'', 'quotes');
	eq(cleanText('fim\u2026 \u2013 \u2014'), 'fim... - -', 'ellipsis and dashes');
	eq(cleanText('corac\u0327a\u0303o'), 'coração', 'NFC');
	eq(cleanText('ação, pão, você, à, ü'), 'ação, pão, você, à, ü', 'Portuguese letters kept');
	const sheet = parseSheet('[[E\u200bm]]Can\u200bção');
	eq(lyric(sheet, 0, 0).words[0], { text: 'Canção', chords: [{ at: 0, chord: 'Em' }], notes: [] }, 'U+200B removed before parsing');
});

// ─── edits ───────────────────────────────────────────────────────────────────

const base = parseSheet(SAMPLE);
const frozen = JSON.stringify(base);

test('setChord: add, replace, inside a word, remove a standalone chord', () => {
	let s = setChord(base, { section: 1, line: 0, word: 1 }, 'A');
	eq(lineText(s, 1, 0), '[[Em]]First [[A]]line of the song', 'chord added');
	s = setChord(s, { section: 1, line: 0, word: 1 }, 'A7');
	eq(lineText(s, 1, 0), '[[Em]]First [[A7]]line of the song', 'chord replaced');
	s = setChord(s, { section: 1, line: 1, word: 0, at: 2 }, 'B7');
	eq(lineText(s, 1, 1), 'Se[[B7]]cond wo[[D]]rd here', 'chord inside a word');
	s = setChord(s, { section: 1, line: 2, word: 2 }, null);
	eq(lineText(s, 1, 2), 'Some word word ((pause))', 'standalone chord removed with its empty word');
	s = setChord(s, { section: 1, line: 0, word: 0 }, null);
	eq(lineText(s, 1, 0), 'First [[A7]]line of the song', 'chord removed');
	assertStable(s, 'setChord');
	eq(setChord(base, { section: 9, line: 0, word: 0 }, 'C'), base, 'bad ref → same sheet');
	eq(serializeSheet(setChord(base, { section: 0, line: 0, word: 0 }, 'C')), SAMPLE, 'non-lyric line → unchanged');
});

test('moveChord: between words, inside a word, from a standalone word', () => {
	let s = moveChord(base, { section: 1, line: 0, word: 0 }, { section: 1, line: 0, word: 1 });
	eq(lineText(s, 1, 0), 'First [[Em]]line of the song', 'moved to the next word');
	s = moveChord(s, { section: 1, line: 1, word: 1, at: 2 }, { section: 1, line: 1, word: 1, at: 0 });
	eq(lineText(s, 1, 1), 'Second [[D]]word here', 'moved inside the word');
	s = moveChord(s, { section: 1, line: 2, word: 2 }, { section: 1, line: 2, word: 3, at: 1 });
	eq(lineText(s, 1, 2), 'Some word w[[G]]ord ((pause))', 'standalone chord moved onto a letter');
	s = moveChord(s, { section: 2, line: 0, word: 0 }, { section: 1, line: 0, word: 0 });
	eq([lineText(s, 1, 0), lineText(s, 2, 0)], ['[[C]]First [[Em]]line of the song', 'Canta comi[[G]]go'], 'moved across sections');
	assertStable(s, 'moveChord');
	eq(moveChord(base, { section: 1, line: 0, word: 1 }, { section: 1, line: 0, word: 0 }), base, 'no chord there → same sheet');
});

test('replaceChordInSection: inline, boxed line and header progression; other sections untouched', () => {
	const s = replaceChordInSection(base, 2, 'C', 'D');
	eq(s.sections[2].prog, [['D', 'G', 'Am', 'F']], 'header progression');
	eq(lineText(s, 2, 0), '[[D]]Canta comi[[G]]go', 'inline');
	eq((s.sections[2].lines[2] as { prog: string[][] }).prog, [['Em', 'D', 'G']], 'boxed line');
	eq(lineText(s, 2, 1), '[[Am]]Agora [[F]]sim', 'line without C keeps its source');
	assert(serializeSheet(s).includes('\n[Refrão][[D-G-Am-F]]((picked))\n'), 'header rewritten');
	eq(s.sections[1], base.sections[1], 'verse untouched');
	assertStable(s, 'replaceChordInSection');
	eq(replaceChordInSection(base, 2, 'B', 'D'), base, 'no occurrence → same sheet');
});

test('addNote / removeNote', () => {
	let s = addNote(base, { section: 2, line: 1, word: 0 }, 'suave');
	eq(lineText(s, 2, 1), '[[Am]]((suave))Agora [[F]]sim', 'note on a chorded word');
	s = addNote(s, { section: 2, line: 1, word: 1, at: 1 }, '(forte)');
	eq(lineText(s, 2, 1), '[[Am]]((suave))Agora [[F]]s((forte))im', 'note inside a word, parens stripped');
	assertStable(s, 'addNote');
	s = removeNote(s, { section: 2, line: 1, word: 0 });
	eq(lineText(s, 2, 1), '[[Am]]Agora [[F]]s((forte))im', 'note removed');
	s = removeNote(s, { section: 1, line: 2, word: 4 });
	eq(lineText(s, 1, 2), 'Some word [[G]] word', 'standalone note removed with its empty word');
	assertStable(s, 'removeNote');
});

test('setSectionType: default PT-BR label, custom label, headerless continuation follows', () => {
	let s = setSectionType(base, 1, 'chorus');
	eq([s.sections[1].type, s.sections[1].label], ['chorus', 'Refrão'], 'type + default label');
	assert(serializeSheet(s).includes('\n[Refrão]\n[[Em]]First line'), 'header rewritten');
	assertStable(s, 'setSectionType');
	s = setSectionType(base, 1, 'bridge', 'Ponte B');
	eq(s.sections[1].label, 'Ponte B', 'custom label');
	const plain = parseSheet(PLAIN);
	s = setSectionType(plain, 0, 'pre');
	eq(s.sections.map((x) => x.type), ['pre', 'pre', 'chorus'], 'continuation takes the type');
	assertStable(s, 'setSectionType continuation');
	s = setSectionType(plain, 1, 'bridge');
	eq(serializeSheet(s), PLAIN.replace('\nLinha três', '\n[Ponte]\nLinha três'), 'headerless block gets a header');
	assertStable(s, 'setSectionType headerless');
});

test('splitSectionAt', () => {
	let s = splitSectionAt(base, { section: 1, line: 1 }, 'pre');
	eq(s.sections.map((x) => [x.type, x.label, x.lines.length]), [
		['intro', 'Intro', 1],
		['verse', 'Verse 1', 1],
		['pre', 'Pré-refrão', 3],
		['chorus', 'Refrão', 4],
		['pre', 'Pré-refrão', 1],
	], 'sections after split');
	assert(serializeSheet(s).includes('[[Em]]First line of the song\n[Pré-refrão]\nSecond wo[[D]]rd here'), 'header inserted');
	assertStable(s, 'splitSectionAt');
	const plain = parseSheet(PLAIN);
	s = splitSectionAt(plain, { section: 0, line: 1 }, 'chorus');
	eq(s.sections.map((x) => [x.type, x.label, x.headerless]), [
		['verse', 'Verso 1', false],
		['chorus', 'Refrão', false],
		['verse', 'Verso', false],
		['chorus', 'Refrão', false],
	], 'following headerless block keeps its type via a header');
	assertStable(s, 'splitSectionAt continuation');
	s = splitSectionAt(plain, { section: 1, line: 0 }, 'bridge');
	eq([s.sections[1].type, s.sections[1].label, s.sections.length], ['bridge', 'Ponte', 3], 'split at line 0 of a headerless block = retype');
	eq(splitSectionAt(base, { section: 1, line: 99 }, 'pre'), base, 'bad line → same sheet');
});

test('setRepeat', () => {
	let s = setRepeat(base, 2, 2);
	eq(s.sections[2].repeat, 2, 'repeat set');
	assert(serializeSheet(s).includes('\n[Refrão][[C-G-Am-F]]((picked))((x2))\n'), 'header carries ((x2))');
	assertStable(s, 'setRepeat');
	s = setRepeat(s, 2, 1);
	eq(serializeSheet(s), SAMPLE, 'repeat 1 removes it and restores the source header');
	s = setRepeat(parseSheet(PLAIN), 1, 3);
	eq([s.sections[1].headerless, s.sections[1].label, s.sections[1].repeat], [false, 'Verso', 3], 'headerless block gets a header');
	assertStable(s, 'setRepeat headerless');
	eq(chordsInOrder(setRepeat(base, 1, 2).sections[1], { expandRepeats: true }), ['Em', 'D', 'G', 'Em', 'D', 'G'], 'section repeat expands');
});

test('edits never mutate their input', () => {
	eq(JSON.stringify(base), frozen, 'base sheet unchanged after all edits');
});

// ─── plain text ──────────────────────────────────────────────────────────────

test('plainText strips all markup', () => {
	eq(
		plainText(base),
		['First line of the song', 'Second word here', 'Some word word', '', 'Canta comigo', 'Agora sim', '', 'Vai subir'].join('\n'),
		'plain text',
	);
	eq(plainText(parseSheet('[Verso]\nA\n[Refrão]\nB\n\n\n\nC')), 'A\n\nB\n\nC', 'section break added, blanks collapsed');
});

test('plain text offsets ↔ word refs', () => {
	const text = plainText(base);
	const comigo = refToOffsets(base, { section: 2, line: 0, word: 1 });
	assert(comigo, 'offsets for "comigo"');
	eq(text.slice(comigo!.start, comigo!.end), 'comigo', 'slice');
	eq(offsetToRef(base, comigo!.start + 2), { section: 2, line: 0, word: 1, at: 2 }, 'offset inside the word');
	eq(offsetToRef(base, text.indexOf(' here')), { section: 1, line: 1, word: 2, at: 0 }, 'offset on a space → next word');
	eq(offsetToRef(base, text.indexOf('\n\nCanta') + 1), null, 'blank line → null');
	eq(refToOffsets(base, { section: 1, line: 2, word: 2 }), null, 'chord-only word has no text');
	const start = text.indexOf('word here');
	eq(rangeToRefs(base, start, start + 'word here'.length), [
		{ section: 1, line: 1, word: 1 },
		{ section: 1, line: 1, word: 2 },
	], 'range → refs');
	// every word with text maps both ways
	let n = 0;
	for (const pl of plainLines(base))
		for (const w of pl.words) {
			const ref = { section: pl.section, line: pl.line as number, word: w.word };
			const off = refToOffsets(base, ref)!;
			eq(text.slice(off.start, off.end), lyric(base, ref.section, ref.line).words[ref.word].text, `slice of ${JSON.stringify(ref)}`);
			eq(offsetToRef(base, off.start), { ...ref, at: 0 }, `offsetToRef of ${JSON.stringify(ref)}`);
			n++;
		}
	eq(n, 17, 'word count');
});

// ─── report ──────────────────────────────────────────────────────────────────

console.log(`markup: ${passed} passed, ${failures.length} failed`);
if (failures.length) {
	console.log(failures.join('\n'));
	throw new Error(`markup: ${failures.length} test(s) failed`);
}
