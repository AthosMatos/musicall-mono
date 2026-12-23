/**
 * Sheet edits made from the Sheet view's gaps and line ends: a new section
 * between (or before / after) the others, and chords after a line's last word
 * (stored as a chord-only word at the end of the line, `… devagar [[G]]`).
 * Pure functions over the parsed Sheet, like the ones in markup.ts.
 */
import { type LineRef, type LyricLine, type Section, sectionTypeLabel, type SectionType, type Sheet, type Word, type WordRef } from "./markup";

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

const wordsOf = (text: string): Word[] =>
  text
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => ({ text: t, chords: [], notes: [] }));

/**
 * Inserts a section of `type` at position `at` (0 = before the first, n = after the last),
 * with `label` as its header and `lines` of lyrics (may be empty). A headerless block right
 * after it gets its own header so it isn't absorbed into the new section on the next parse.
 */
export function insertSection(sheet: Sheet, at: number, type: SectionType, label: string, lines: string[] = []): Sheet {
  const idx = Math.max(0, Math.min(sheet.sections.length, Math.floor(at)));
  const section: Section = {
    type,
    label: label.replace(/[[\]\n]/g, "").trim() || sectionTypeLabel(type),
    prog: [],
    notes: [],
    repeat: 1,
    lines: lines.map((l) => l.trim()).filter(Boolean).map((l): LyricLine => ({ kind: "lyric", words: wordsOf(l) })),
    headerless: false,
  };
  const sections = [...sheet.sections.slice(0, idx), section, ...sheet.sections.slice(idx)];
  const after = sections[idx + 1];
  if (after && after.headerless) sections[idx + 1] = { ...after, headerless: false, label: after.label ?? sectionTypeLabel(after.type) };
  return { ...sheet, sections };
}

function lyricLine(sheet: Sheet, ref: LineRef): LyricLine | null {
  const line = sheet.sections[ref.section]?.lines[ref.line];
  return line && line.kind === "lyric" ? line : null;
}

/** True when word `wi` is a chord-only word ending its line (a chord after the last word). */
export function isLineEndChord(line: LyricLine, wi: number): boolean {
  return wi === line.words.length - 1 && !line.words[wi].text && line.words[wi].chords.length > 0;
}

/** True when a chord can still move right: it isn't already after the line's last word. */
export function canMoveChordRight(sheet: Sheet, ref: WordRef): boolean {
  const line = lyricLine(sheet, ref);
  return !!line && !isLineEndChord(line, ref.word);
}

function edit(sheet: Sheet, ref: LineRef, fn: (line: LyricLine) => void): Sheet {
  const sections = sheet.sections.slice();
  const sec = clone(sections[ref.section]);
  const line = sec.lines[ref.line] as LyricLine;
  fn(line);
  delete line.src;
  line.words = line.words.filter((w) => w.text || w.chords.length || w.notes.length);
  if (!line.words.length) sec.lines.splice(ref.line, 1);
  sections[ref.section] = sec;
  return { ...sheet, sections };
}

function endWord(line: LyricLine): Word {
  const last = line.words[line.words.length - 1];
  if (last && !last.text) return last;
  const w: Word = { text: "", chords: [], notes: [] };
  line.words.push(w);
  return w;
}

/** Moves a chord (the one at `from.at`, or the word's first) to after the line's last word. */
export function moveChordToLineEnd(sheet: Sheet, from: WordRef): Sheet {
  const line = lyricLine(sheet, from);
  const w = line?.words[from.word];
  if (!line || !w || isLineEndChord(line, from.word)) return sheet;
  const k = from.at === undefined ? (w.chords.length ? 0 : -1) : w.chords.findIndex((c) => Math.min(c.at, w.text.length) === Math.min(from.at ?? 0, w.text.length));
  if (k < 0) return sheet;
  const chord = w.chords[k].chord;
  return edit(sheet, from, (l) => {
    l.words[from.word].chords.splice(k, 1);
    const end = endWord(l);
    end.chords = end.chords.filter((c) => c.chord !== chord);
    end.chords.push({ at: 0, chord });
  });
}

/** Puts a chord after the line's last word (replacing one already there). */
export function setLineEndChord(sheet: Sheet, ref: LineRef, chord: string): Sheet {
  const name = chord.replace(/[[\]\n]/g, "").trim();
  if (!name || !lyricLine(sheet, ref)) return sheet;
  return edit(sheet, ref, (l) => {
    endWord(l).chords = [{ at: 0, chord: name }];
  });
}

/** Index after a section's last non-blank line (where new lines go). */
function endOf(sec: Section): number {
  let i = sec.lines.length;
  while (i > 0 && sec.lines[i - 1].kind === "blank") i--;
  return i;
}

function editSection(sheet: Sheet, si: number, fn: (sec: Section) => void): Sheet {
  if (!sheet.sections[si]) return sheet;
  const sections = sheet.sections.slice();
  const sec = clone(sections[si]);
  fn(sec);
  sections[si] = sec;
  return { ...sheet, sections };
}

/** Adds lyric lines (no chords yet) at the end of a section. Empty lines are skipped. */
export function appendLyricLines(sheet: Sheet, sectionIdx: number, lines: string[]): Sheet {
  const add = lines.map((l) => l.trim()).filter(Boolean);
  if (!add.length) return sheet;
  return editSection(sheet, sectionIdx, (sec) => {
    sec.lines.splice(endOf(sec), 0, ...add.map((l): LyricLine => ({ kind: "lyric", words: wordsOf(l) })));
  });
}

/** Adds a line of chords only (e.g. an intro) at the end of a section: `[[Am-F-C-G]]`. */
export function appendChordLine(sheet: Sheet, sectionIdx: number, chords: string[]): Sheet {
  const tokens = chords.map((c) => c.replace(/[[\]\n;\s-]/g, "").trim()).filter(Boolean);
  if (!tokens.length) return sheet;
  return editSection(sheet, sectionIdx, (sec) => {
    sec.lines.splice(endOf(sec), 0, { kind: "progression", prog: [tokens] });
  });
}

/** Removes one line from a section. */
export function removeLine(sheet: Sheet, ref: LineRef): Sheet {
  if (!sheet.sections[ref.section]?.lines[ref.line]) return sheet;
  return editSection(sheet, ref.section, (sec) => {
    sec.lines.splice(ref.line, 1);
  });
}

/**
 * Removes one block. When it carried the [tag] of a section with more stanzas, the next
 * stanza takes the tag over (with its chords, notes and repeat), so it stays that section.
 */
export function removeSection(sheet: Sheet, sectionIdx: number): Sheet {
  const gone = sheet.sections[sectionIdx];
  if (!gone) return sheet;
  const sections = sheet.sections.filter((_, i) => i !== sectionIdx);
  const next = sections[sectionIdx];
  if (!gone.headerless && next && next.headerless && next.type === gone.type) sections[sectionIdx] = { ...gone, lines: next.lines };
  return { ...sheet, sections };
}
