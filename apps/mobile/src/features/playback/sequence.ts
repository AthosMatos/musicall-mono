/**
 * Turns what is on screen into playback steps (see media/playback.ts): the
 * Sheet's chords in reading order, a progression's chips, or a tab's columns.
 * Each step keeps a `ref` saying where it sits, so the screen can draw the
 * needle over it.
 */
import type { PlayStep } from "@/media/playback";
import { parseChord } from "@/music/chords";
import { isRepeatToken, isSingleNoteToken, type Section, type Sheet } from "@/music/markup";
import { isBar, type TabData } from "@/music/tab";

/** Where a Sheet step is: a chord on a word, or a chip of a progression line / the section header. */
export type SheetStepRef =
  | { kind: "word"; section: number; line: number; word: number; at: number }
  | { kind: "prog"; section: number; line: number | null; index: number };

export interface Voicing {
  /** The chord shape this song uses, if any (frets per string, low → high; -1 = muted). */
  shapeFor?: (name: string) => { frets: number[] } | null;
  tuningMidi: number[];
  capo: number;
}

const playable = (tok: string) => !!tok && !isRepeatToken(tok) && !isSingleNoteToken(tok) && parseChord(tok) !== null;

/** Exact notes of a chord as fretted on this song's shape, or undefined to voice it from its name. */
export function chordMidi(name: string, v: Voicing): number[] | undefined {
  const shape = v.shapeFor?.(name);
  if (!shape) return undefined;
  const notes = shape.frets.flatMap((f, s) => (f < 0 || s >= v.tuningMidi.length ? [] : [v.tuningMidi[s] + v.capo + f]));
  return notes.length ? notes : undefined;
}

function sectionSteps(sec: Section, si: number, beats: number, v: Voicing): PlayStep[] {
  const out: PlayStep[] = [];
  let inline = false;
  sec.lines.forEach((line, li) => {
    if (line.kind === "progression") {
      let i = 0;
      for (const bar of line.prog)
        for (const tok of bar) {
          if (playable(tok)) out.push({ chord: tok, midi: chordMidi(tok, v), beats, ref: { kind: "prog", section: si, line: li, index: i } satisfies SheetStepRef });
          i++;
        }
    } else if (line.kind === "lyric") {
      line.words.forEach((w, wi) =>
        [...w.chords]
          .sort((a, b) => a.at - b.at)
          .forEach((c) => {
            if (!playable(c.chord)) return;
            inline = true;
            out.push({ chord: c.chord, midi: chordMidi(c.chord, v), beats, ref: { kind: "word", section: si, line: li, word: wi, at: c.at } satisfies SheetStepRef });
          }),
      );
    }
  });
  if (!inline && !out.length) {
    // Only a header progression ([Verso][[Am C G F]]): play that.
    let i = 0;
    for (const bar of sec.prog)
      for (const tok of bar) {
        if (playable(tok)) out.push({ chord: tok, midi: chordMidi(tok, v), beats, ref: { kind: "prog", section: si, line: null, index: i } satisfies SheetStepRef });
        i++;
      }
  }
  const reps = Math.max(1, sec.repeat || 1);
  return reps === 1 ? out : Array.from({ length: reps }, () => out).flat();
}

/** The Sheet in reading order (repeats expanded); `only` plays one section. */
export function sheetSteps(sheet: Sheet, beats: number, v: Voicing, only?: number): PlayStep[] {
  return sheet.sections.flatMap((sec, si) => (only === undefined || only === si ? sectionSteps(sec, si, beats, v) : []));
}

/** A progression's chips, one step each; ref = the chip index. */
export function progSteps(chords: string[], beats: number, v: Voicing): PlayStep[] {
  return chords.flatMap((c, i) => (playable(c) ? [{ chord: c, midi: chordMidi(c, v), beats, ref: i }] : []));
}

/** A tab's note columns, an eighth note each (bars take no time); ref = the event index. */
export function tabSteps(data: TabData, tuningMidi: number[], capo: number): PlayStep[] {
  const out: PlayStep[] = [];
  data.events.forEach((ev, i) => {
    if (isBar(ev)) return;
    const midi = ev.notes.flatMap((n) => (n.s >= 0 && n.s < tuningMidi.length && n.f >= 0 ? [tuningMidi[n.s] + capo + n.f] : []));
    out.push({ chord: null, midi: midi.length ? midi : undefined, beats: 0.5, ref: i });
  });
  return out;
}
