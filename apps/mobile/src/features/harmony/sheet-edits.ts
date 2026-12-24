/**
 * Writes Harmonia changes back to the song: chord swaps inside one section, or a reharmonized copy of a
 * section appended as a variation. Every change returns what Undo needs.
 */
import { addChordToPart, removeChordFromPart, restoreSheets, saveSheet, type SheetSnapshot, type SongPart } from "@/db";
import { replaceChordInSection, type Section, serializeSheet, type Sheet } from "@/music/markup";
import type Realm from "realm";

export interface SheetUndo {
  /** Every part's Sheet before the change. */
  sheets: SheetSnapshot;
  /** Chords this change added to the sheet part (removed again on Undo). */
  addedChords: string[];
  partId: string | null;
}

/**
 * Replaces several chords of a section at once. Goes through placeholders so a swap chain
 * (A→B while B→C) never turns A into C.
 */
export function replaceChords(sheet: Sheet, sectionIdx: number, pairs: [string, string][]): Sheet {
  const seen = new Set<string>();
  const uniq = pairs.filter(([from, to]) => {
    if (from === to || seen.has(from)) return false;
    seen.add(from);
    return true;
  });
  const tmp = (i: number) => `⟦${i}⟧`;
  let next = sheet;
  uniq.forEach(([from], i) => (next = replaceChordInSection(next, sectionIdx, from, tmp(i))));
  uniq.forEach(([, to], i) => (next = replaceChordInSection(next, sectionIdx, tmp(i), to)));
  return next;
}

/** `text` with a copy of `section` (relabelled, chords swapped) appended at the end of the sheet. */
export function appendVariation(text: string, section: Section, label: string, pairs: [string, string][]): string {
  const copy = JSON.parse(JSON.stringify(section)) as Section;
  copy.label = label;
  copy.headerless = false;
  delete copy.src;
  while (copy.lines.length && copy.lines[copy.lines.length - 1].kind === "blank") copy.lines.pop();
  const block = serializeSheet(replaceChords({ sections: [copy] }, 0, pairs));
  const head = text.replace(/\s+$/, "");
  return head ? `${head}\n\n${block}` : block;
}

/** Saves new sheet markup and files `newChords` under the part whose Sheet it is. Returns the Undo data. */
export function commitSheet(
  realm: Realm,
  songId: string,
  next: string,
  sheetPart: SongPart | null,
  newChords: string[],
): SheetUndo {
  const sheets = saveSheet(realm, songId, next, sheetPart?.id);
  const addedChords: string[] = [];
  if (sheetPart) {
    for (const chord of newChords) {
      if (sheetPart.chords.includes(chord) || addedChords.includes(chord)) continue;
      addChordToPart(realm, sheetPart.id, chord);
      addedChords.push(chord);
    }
  }
  return { sheets, addedChords, partId: sheetPart?.id ?? null };
}

/** Restores the sheet as it was and drops the chords the change had added to the part. */
export function undoSheet(realm: Realm, songId: string, undo: SheetUndo): void {
  restoreSheets(realm, songId, undo.sheets);
  if (undo.partId) for (const chord of undo.addedChords) removeChordFromPart(realm, undo.partId, chord);
}
