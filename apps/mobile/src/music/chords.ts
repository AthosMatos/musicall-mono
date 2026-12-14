// Chord qualities, chord-name parsing, naming and transposition.

import { mod12, parseNotePrefix, pc, spell } from "./notes";

interface QualityDef {
  name: string;
  /** Intervals in semitones from the root, reduced to one octave. */
  intervals: number[];
  /** Intervals a voicing may leave out (used only when nothing matches exactly). */
  optional?: number[];
}

// Order matters: it is the tie-break priority for chord detection (most common first).
const QUALITY_DEFS: QualityDef[] = [
  { name: "", intervals: [0, 4, 7] },
  { name: "m", intervals: [0, 3, 7] },
  { name: "7", intervals: [0, 4, 7, 10], optional: [7] },
  { name: "m7", intervals: [0, 3, 7, 10], optional: [7] },
  { name: "maj7", intervals: [0, 4, 7, 11], optional: [7] },
  { name: "5", intervals: [0, 7] },
  { name: "sus4", intervals: [0, 5, 7] },
  { name: "sus2", intervals: [0, 2, 7] },
  { name: "add9", intervals: [0, 2, 4, 7], optional: [7] },
  { name: "madd9", intervals: [0, 2, 3, 7], optional: [7] },
  { name: "6", intervals: [0, 4, 7, 9], optional: [7] },
  { name: "m6", intervals: [0, 3, 7, 9], optional: [7] },
  { name: "dim", intervals: [0, 3, 6] },
  { name: "aug", intervals: [0, 4, 8] },
  { name: "7sus4", intervals: [0, 5, 7, 10], optional: [7] },
  { name: "m7b5", intervals: [0, 3, 6, 10] },
  { name: "dim7", intervals: [0, 3, 6, 9] },
  { name: "9", intervals: [0, 2, 4, 7, 10], optional: [7] },
  { name: "m9", intervals: [0, 2, 3, 7, 10], optional: [7] },
  { name: "maj9", intervals: [0, 2, 4, 7, 11], optional: [7] },
  { name: "6/9", intervals: [0, 2, 4, 7, 9], optional: [7] },
  { name: "11", intervals: [0, 2, 5, 7, 10], optional: [2, 7] },
  { name: "13", intervals: [0, 2, 4, 7, 9, 10], optional: [2, 7] },
  { name: "7#9", intervals: [0, 3, 4, 7, 10], optional: [7] },
  { name: "7b9", intervals: [0, 1, 4, 7, 10], optional: [7] },
];

/** Quality name → intervals (semitones from the root, within one octave). */
export const QUALITIES: Record<string, number[]> = {};
/** Intervals that may be omitted in a voicing, per quality. */
export const QUALITY_OPTIONAL: Record<string, number[]> = {};
for (const d of QUALITY_DEFS) {
  QUALITIES[d.name] = d.intervals;
  QUALITY_OPTIONAL[d.name] = d.optional ?? [];
}
/** Quality names in priority order (most common first). */
export const QUALITY_ORDER: string[] = QUALITY_DEFS.map((d) => d.name);

// Alternative spellings → canonical quality. Looked up as typed, then without parentheses.
const ALIASES: Record<string, string> = {
  M: "",
  maj: "",
  major: "",
  min: "m",
  mi: "m",
  "-": "m",
  "°": "dim",
  o: "dim",
  "+": "aug",
  "#5": "aug",
  "5+": "aug",
  sus: "sus4",
  "4": "sus4",
  "2": "sus2",
  add2: "add9",
  madd2: "madd9",
  min7: "m7",
  mi7: "m7",
  "-7": "m7",
  M7: "maj7",
  "7M": "maj7",
  ma7: "maj7",
  "Δ": "maj7",
  "Δ7": "maj7",
  "ø": "m7b5",
  "ø7": "m7b5",
  "m7-5": "m7b5",
  "-7b5": "m7b5",
  "°7": "dim7",
  o7: "dim7",
  "7sus": "7sus4",
  "74": "7sus4",
  "79": "9",
  m79: "m9",
  M9: "maj9",
  "7M9": "maj9",
  maj79: "maj9",
  "69": "6/9",
  "6add9": "6/9",
  "711": "11",
  "713": "13",
  "7+9": "7#9",
  "7-9": "7b9",
};

const has = (obj: object, k: string): boolean => Object.prototype.hasOwnProperty.call(obj, k);

/** True when `q` is a key of QUALITIES. */
export function isQuality(q: string): boolean {
  return has(QUALITIES, q);
}

function lookupQuality(raw: string): string | null {
  const tries = [raw, raw.replace(/[()]/g, "")];
  for (const t of tries) {
    if (has(QUALITIES, t)) return t;
    if (has(ALIASES, t)) return ALIASES[t];
  }
  // Case-insensitive fallback for spelled-out words ("Maj7", "SUS4", "Dim").
  if (raw.length > 2) {
    const lower = raw.replace(/[()]/g, "").toLowerCase();
    for (const q of QUALITY_ORDER) if (q.length > 1 && q.toLowerCase() === lower) return q;
    for (const a of Object.keys(ALIASES)) if (a.length > 2 && a.toLowerCase() === lower) return ALIASES[a];
  }
  return null;
}

export interface ParsedChord {
  root: number;
  quality: string;
  /** Present only for slash chords whose bass differs from the root. */
  bass?: number;
}

function normalizeChordText(name: string): string {
  return name.trim().replace(/♯/g, "#").replace(/♭/g, "b").replace(/º/g, "°").replace(/\s+/g, "");
}

function splitBass(rest: string): { body: string; bass?: number } {
  const slash = rest.lastIndexOf("/");
  if (slash >= 0) {
    const b = pc(rest.slice(slash + 1));
    if (b !== null) return { body: rest.slice(0, slash), bass: b };
  }
  return { body: rest };
}

/**
 * Parses "Am7", "C/E", "F#m7b5", "Bb", "Dsus4", "G5", "C°", "Bø", "C7M", "Am(add9)"…
 * Returns null when the root or the quality is not recognized.
 */
export function parseChord(name: string): ParsedChord | null {
  const t = normalizeChordText(name);
  const root = parseNotePrefix(t);
  if (!root) return null;
  const { body, bass } = splitBass(t.slice(root.length));
  const quality = lookupQuality(body);
  if (quality === null) return null;
  return bass !== undefined && bass !== root.pc ? { root: root.pc, quality, bass } : { root: root.pc, quality };
}

/**
 * Like parseChord, but an unknown quality falls back to its longest recognized prefix
 * ("Am7(11)" → Am7, "C7(b13)" → C7). Useful for analysing free text typed by users.
 */
export function parseChordLoose(name: string): ParsedChord | null {
  const strict = parseChord(name);
  if (strict) return strict;
  const t = normalizeChordText(name);
  const root = parseNotePrefix(t);
  if (!root) return null;
  const { body, bass } = splitBass(t.slice(root.length));
  for (let n = body.length - 1; n >= 0; n--) {
    const q = lookupQuality(body.slice(0, n));
    if (q !== null) return bass !== undefined && bass !== root.pc ? { root: root.pc, quality: q, bass } : { root: root.pc, quality: q };
  }
  return null;
}

/** Builds a chord name: chordName(9, "m7") → "Am7"; chordName(0, "", 4) → "C/E". */
export function chordName(root: number, quality: string, bass?: number, preferFlats?: boolean): string {
  const slash = bass !== undefined && mod12(bass) !== mod12(root) ? "/" + spell(bass, preferFlats) : "";
  return spell(root, preferFlats) + quality + slash;
}

/**
 * Transposes a chord name, keeping the suffix exactly as written ("C7M" → "D7M").
 * Spelling: `preferFlats` when given; otherwise flat roots stay flat, sharp roots stay sharp,
 * and natural roots use the common spelling (C#, Eb, F#, Ab, Bb). Unparseable names are returned unchanged.
 */
export function transposeChord(name: string, semitones: number, preferFlats?: boolean): string {
  const t = name.trim().replace(/♯/g, "#").replace(/♭/g, "b");
  const root = parseNotePrefix(t);
  if (!root) return name;
  const pref = (acc: number): boolean | undefined => (acc < 0 ? true : acc > 0 ? false : undefined);
  const rootPref = preferFlats ?? pref(root.accidental);
  let rest = t.slice(root.length);
  let bassText = "";
  const slash = rest.lastIndexOf("/");
  if (slash >= 0) {
    const b = parseNotePrefix(rest.slice(slash + 1));
    if (b && b.length === rest.length - slash - 1) {
      const bassPref = preferFlats ?? (b.accidental !== 0 ? pref(b.accidental) : rootPref);
      bassText = "/" + spell(b.pc + semitones, bassPref);
      rest = rest.slice(0, slash);
    }
  }
  return spell(root.pc + semitones, rootPref) + rest + bassText;
}

/** Pitch classes of a chord (root first, slash bass appended when not already present). [] if unparseable. */
export function chordPcs(name: string): number[] {
  const p = parseChordLoose(name);
  if (!p) return [];
  const out: number[] = [];
  for (const iv of QUALITIES[p.quality]) {
    const n = mod12(p.root + iv);
    if (!out.includes(n)) out.push(n);
  }
  if (p.bass !== undefined && !out.includes(p.bass)) out.push(p.bass);
  return out;
}

export type TriadKind = "major" | "minor" | "dim" | "aug" | "sus" | "power";

/** Broad family of a quality, from its 3rd and 5th. */
export function triadKind(quality: string): TriadKind {
  const iv = isQuality(quality) ? QUALITIES[quality] : QUALITIES[""];
  if (iv.includes(4)) return iv.includes(8) && !iv.includes(7) ? "aug" : "major";
  if (iv.includes(3)) return iv.includes(6) && !iv.includes(7) ? "dim" : "minor";
  if (iv.includes(2) || iv.includes(5)) return "sus";
  return "power";
}

/** Whether a quality contains a 7th (dominant, major or diminished). */
export function hasSeventh(quality: string): boolean {
  const iv = isQuality(quality) ? QUALITIES[quality] : [];
  return iv.includes(10) || iv.includes(11) || quality === "dim7";
}

/** Same chord regardless of spelling ("A#m" vs "Bbm")? Compares root, quality and bass. */
export function sameChord(a: string, b: string): boolean {
  const pa = parseChord(a);
  const pb = parseChord(b);
  if (!pa || !pb) return a.trim() === b.trim();
  return pa.root === pb.root && pa.quality === pb.quality && pa.bass === pb.bass;
}
