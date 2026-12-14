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

/** How a section's card is framed on screen, mirroring the printed sheet's bars. */
export interface SectionFrameStyle {
  color: string;
  style: "solid" | "dotted" | "dashed";
  /** A second thin line inside (pre-chorus, solo). */
  double: boolean;
  /** Which sides carry the line: all, top and bottom only (outro), or none. */
  sides: "all" | "tb" | "none";
  /** Light tint inside (chorus). */
  tint: string | null;
}

const withAlpha = (hex: string, a: number) => {
  const h = hex.replace("#", "");
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
};

export function sectionFrame(type: SectionType): SectionFrameStyle {
  const c = SECTION_COLOR[type];
  const color = withAlpha(c, 0.6);
  switch (type) {
    case "intro":
      return { color, style: "dotted", double: false, sides: "all", tint: null };
    case "pre":
      return { color, style: "solid", double: true, sides: "all", tint: null };
    case "chorus":
      return { color, style: "solid", double: false, sides: "all", tint: withAlpha(c, 0.09) };
    case "bridge":
      return { color, style: "dashed", double: false, sides: "all", tint: null };
    case "solo":
      return { color, style: "dashed", double: true, sides: "all", tint: null };
    case "outro":
      return { color, style: "solid", double: false, sides: "tb", tint: null };
    case "other":
      return { color, style: "solid", double: false, sides: "none", tint: null };
    default:
      return { color, style: "solid", double: false, sides: "all", tint: null };
  }
}

/** The section name tag's look per type (box, filled, dashed box, underline, overline…). */
export function sectionTagStyle(type: SectionType): object {
  const c = withAlpha(SECTION_COLOR[type], 0.6);
  switch (type) {
    case "intro":
    case "other":
      return { borderBottomWidth: 1.5, borderColor: c, borderRadius: 0, paddingHorizontal: 0 };
    case "outro":
      return { borderTopWidth: 1.5, borderColor: c, borderRadius: 0, paddingHorizontal: 0 };
    case "bridge":
      return { borderWidth: 1.5, borderStyle: "dashed", borderColor: c };
    case "solo":
      return { borderWidth: 2.5, borderColor: c };
    case "chorus":
      return { backgroundColor: SECTION_COLOR[type] };
    default:
      return { borderWidth: 1.5, borderColor: c };
  }
}
