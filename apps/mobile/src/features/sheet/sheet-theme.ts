import type { SectionType } from "@/music/markup";
import { colors } from "@/theme";

/** On-screen colour per section type (the printed sheet stays black & white). */
export const SECTION_COLOR: Record<SectionType, string> = {
  intro: colors.ink3,
  verse: colors.accent,
  pre: "#d88a4a",
  chorus: colors.amber,
  bridge: colors.success,
  solo: "#a58fd0",
  outro: colors.ink3,
  other: colors.meta,
};

/** Chords on screen are blue so they never read as a section colour. */
export const CHORD_COLOR = "#8fb8de";

/** Smallest repeating cycle of the chords in reading order (Am F C G Am F → Am F C G). */
export function cycleOf(chords: string[]): string[] {
  const seq: string[] = [];
  for (const c of chords) if (c && !c.startsWith("*") && seq[seq.length - 1] !== c) seq.push(c);
  for (let p = 1; p <= seq.length; p++) {
    if (seq.every((c, i) => c === seq[i % p])) return seq.slice(0, p);
  }
  return seq;
}
