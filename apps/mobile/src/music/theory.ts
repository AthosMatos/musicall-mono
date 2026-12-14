// Harmony analysis: key detection, roman numerals, functions, substitutions, modes and moods.
// Language-free: everything a person reads comes back as stable ids and note / chord names, and the UI
// words them (see src/features/harmony/text.ts).

import { chordPcs, hasSeventh, parseChordLoose, QUALITIES, triadKind, type ParsedChord, type TriadKind } from "./chords";
import { keyPrefersFlats, mod12, parseNotePrefix, spell, spellWithLetter } from "./notes";
import { deriveProgression } from "./progression";

// ─── Keys ────────────────────────────────────────────────────────────────────

export type Mode = "major" | "minor";
export interface Key {
  tonic: number;
  mode: Mode;
}
export type HarmonicFunction = "T" | "SD" | "D" | "borrowed";

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

const MAJOR_TONIC_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const MINOR_TONIC_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];

/** Conventional spelling of the key's tonic (Db major, G# minor, F# major…). */
export function keyTonicName(key: Key): string {
  return (key.mode === "minor" ? MINOR_TONIC_NAMES : MAJOR_TONIC_NAMES)[mod12(key.tonic)];
}

/** "G", "Em", "Bb". */
export function keyName(key: Key): string {
  return keyTonicName(key) + (key.mode === "minor" ? "m" : "");
}

const SOLFEGE: Array<[RegExp, number]> = [
  [/^d[oó]/i, 0],
  [/^r[eé]/i, 2],
  [/^mi/i, 4],
  [/^f[aá]/i, 5],
  [/^sol/i, 7],
  [/^l[aá]/i, 9],
  [/^si/i, 11],
];

/** Parses "G", "Em", "C#m", "Bb", "A minor", "Sol maior", "Lá menor", "Mi♭"… Returns null if unrecognized. */
export function parseKey(text: string | null | undefined): Key | null {
  if (!text) return null;
  const t = text.trim().replace(/♯/g, "#").replace(/♭/g, "b");
  let tonic: number | null = null;
  let rest = "";
  for (const [re, p] of SOLFEGE) {
    const m = re.exec(t);
    if (m) {
      let i = m[0].length;
      let acc = 0;
      while (t[i] === "#" || t[i] === "b") acc += t[i++] === "#" ? 1 : -1;
      tonic = mod12(p + acc);
      rest = t.slice(i);
      break;
    }
  }
  if (tonic === null) {
    const n = parseNotePrefix(t);
    if (!n) return null;
    tonic = n.pc;
    rest = t.slice(n.length);
  }
  if (rest.trim() === "M") return { tonic, mode: "major" };
  const r = rest.trim().toLowerCase();
  if (r === "" || r === "maior" || r === "major" || r === "maj") return { tonic, mode: "major" };
  if (r === "m" || r === "min" || r === "menor" || r === "minor" || r === "-") return { tonic, mode: "minor" };
  return null;
}

/** Pitch classes of the key's scale (natural minor for minor keys). */
export function scaleOf(key: Key): number[] {
  return (key.mode === "minor" ? MINOR_SCALE : MAJOR_SCALE).map((iv) => mod12(key.tonic + iv));
}

// Interval from the tonic → [degree index, accidental]. Minor keys use the same
// parallel-major numerals (i–bVII–bVI), except the tritone, read as bV.
const DEGREE_MAJOR: Array<[number, string]> = [
  [0, ""], [1, "b"], [1, ""], [2, "b"], [2, ""], [3, ""], [3, "#"], [4, ""], [5, "b"], [5, ""], [6, "b"], [6, ""],
];
function degreeOf(interval: number, mode: Mode): [number, string] {
  const i = mod12(interval);
  if (mode === "minor" && i === 6) return [4, "b"];
  return DEGREE_MAJOR[i];
}

function tonicLetter(key: Key): number {
  return parseNotePrefix(keyTonicName(key))?.letter ?? 0;
}

const AWKWARD = ["Cb", "Fb", "E#", "B#"];

/**
 * Spells `pitch` on a given letter. Chord names (default) avoid double accidentals and Cb/Fb/E#/B#,
 * falling back to the key's sharp/flat preference; `strict` (scale display) keeps E#/B#/Cb/Fb.
 */
function letterSpell(letter: number, pitch: number, key: Key, strict = false): string {
  const s = spellWithLetter(letter, pitch);
  if (s && s.length <= 2 && (strict || !AWKWARD.includes(s))) return s;
  return spell(pitch, keyPrefersFlats(key.tonic, key.mode === "minor"));
}

/** Spells a pitch class by its scale degree in the key (bVI of G → Eb, vii of E → D#). */
export function spellInKey(pitch: number, key: Key): string {
  const [deg] = degreeOf(pitch - key.tonic, key.mode);
  return letterSpell(tonicLetter(key) + deg, pitch, key);
}

/** Chord name spelled for the key. */
export function chordNameInKey(root: number, quality: string, key: Key, bass?: number): string {
  const slash = bass !== undefined && mod12(bass) !== mod12(root) ? "/" + spellInKey(bass, key) : "";
  return spellInKey(root, key) + quality + slash;
}

/**
 * All chord tones belong to the key's scale. In minor keys the V and vii° of the
 * harmonic minor (E7 and G#dim in A minor) also count.
 */
export function isDiatonic(chord: string, key: Key): boolean {
  const p = parseChordLoose(chord);
  if (!p) return false;
  const pcs = chordPcs(chord);
  const scale = scaleOf(key);
  if (pcs.every((x) => scale.includes(x))) return true;
  if (key.mode === "minor") {
    const i = mod12(p.root - key.tonic);
    if (i === 7 || i === 11) {
      const hm = HARMONIC_MINOR.map((iv) => mod12(key.tonic + iv));
      return pcs.every((x) => hm.includes(x));
    }
  }
  return false;
}

function romanSuffix(quality: string, kind: TriadKind): string {
  switch (quality) {
    case "":
    case "m":
      return "";
    case "dim":
      return "°";
    case "dim7":
      return "°7";
    case "m7b5":
      return "ø";
    case "aug":
      return "+";
    default:
      return kind === "minor" && quality.startsWith("m") ? quality.slice(1) : quality;
  }
}

/** "IV", "vi", "vii°", "bVII", "V7", "IVmaj7", "iiø"… Upper case for major-family chords. "?" if unparseable. */
export function romanNumeral(chord: string, key: Key): string {
  const p = parseChordLoose(chord);
  if (!p) return "?";
  const [deg, acc] = degreeOf(p.root - key.tonic, key.mode);
  const kind = triadKind(p.quality);
  const base = kind === "minor" || kind === "dim" ? ROMAN[deg].toLowerCase() : ROMAN[deg];
  return acc + base + romanSuffix(p.quality, kind);
}

/** Roman numeral without quality marks ("V7" → "V", "vii°" → "vii"). */
function romanCore(chord: string, key: Key): string {
  const p = parseChordLoose(chord);
  if (!p) return "?";
  const [deg, acc] = degreeOf(p.root - key.tonic, key.mode);
  const kind = triadKind(p.quality);
  return acc + (kind === "minor" || kind === "dim" ? ROMAN[deg].toLowerCase() : ROMAN[deg]);
}

const FN_MAJOR: Record<number, HarmonicFunction> = { 0: "T", 2: "SD", 4: "T", 5: "SD", 7: "D", 9: "T", 11: "D" };
const FN_MINOR: Record<number, HarmonicFunction> = { 0: "T", 2: "SD", 3: "T", 5: "SD", 7: "D", 8: "SD", 10: "D", 11: "D" };

/**
 * T (tonic: rest), SD (subdominant: moving away), D (dominant: tension) for diatonic chords;
 * "borrowed" for anything outside the key.
 */
export function harmonicFunction(chord: string, key: Key): HarmonicFunction {
  const p = parseChordLoose(chord);
  if (!p || !isDiatonic(chord, key)) return "borrowed";
  const table = key.mode === "minor" ? FN_MINOR : FN_MAJOR;
  return table[mod12(p.root - key.tonic)] ?? "borrowed";
}

/**
 * Where a chord comes from relative to the key:
 * - `secondary`: a secondary dominant; `target` is the roman numeral it resolves to (A7 in C → "ii").
 * - `borrowed`: modal borrowing; `mode` is the MODES id it comes from ("ionian" / "aeolian" being the
 *   parallel major / minor key).
 * - `chromatic`: anything else, including unparseable chords.
 */
export type ChordOrigin =
  | { kind: "diatonic" }
  | { kind: "secondary"; target: string }
  | { kind: "borrowed"; mode: string }
  | { kind: "chromatic" };

/** Where a chord comes from relative to the key. */
export function chordOrigin(chord: string, key: Key): ChordOrigin {
  const p = parseChordLoose(chord);
  if (!p) return { kind: "chromatic" };
  if (isDiatonic(chord, key)) return { kind: "diatonic" };
  const iv = QUALITIES[p.quality];
  const secondary = (): ChordOrigin | null => {
    if (!iv.includes(4) || iv.includes(11) || iv.includes(8)) return null;
    const target = mod12(p.root + 5);
    const ti = mod12(target - key.tonic);
    const scale = key.mode === "minor" ? MINOR_SCALE : MAJOR_SCALE;
    const d = scale.indexOf(ti);
    if (d < 0 || ti === 0 || triadOn(scale, d) === "dim") return null;
    const name = spellInKey(target, key) + triadOn(scale, d);
    return { kind: "secondary", target: romanNumeral(name, key) };
  };
  const pcs = chordPcs(chord);
  const borrowed = (modes: number[]): ChordOrigin | null => {
    for (const m of modes) {
      const sc = MODES[m].intervals.map((x) => mod12(key.tonic + x));
      if (pcs.every((x) => sc.includes(x))) return { kind: "borrowed", mode: MODES[m].id };
    }
    return null;
  };
  // Dominant sevenths read first as secondary dominants (D7 in C = V of V); plain triads first as
  // modal borrowing (D in C = Lydian II, D in Am = Dorian IV).
  const common = key.mode === "minor" ? [3, 1, 5] : [4, 2, 3, 5, 0];
  const rare = key.mode === "minor" ? [2, 0, 6] : [6];
  const isDom7 = iv.includes(4) && iv.includes(10);
  return (
    (isDom7 ? secondary() ?? borrowed(common) : borrowed(common) ?? secondary()) ??
    borrowed(rare) ?? { kind: "chromatic" }
  );
}

/** 0–1 harmonic tension: tonic low, subdominant mid, dominant high, borrowed mid-high. */
export function tension(chord: string, key: Key): number {
  const p = parseChordLoose(chord);
  if (!p) return 0.5;
  const fn = harmonicFunction(chord, key);
  const i = mod12(p.root - key.tonic);
  let t: number;
  if (fn === "T") t = i === 0 ? 0.1 : 0.25;
  else if (fn === "SD") t = 0.45;
  else if (fn === "D") t = i === 7 ? 0.8 : i === 11 ? 0.85 : 0.65;
  else t = chordOrigin(chord, key).kind === "secondary" ? 0.7 : 0.6;
  const q = p.quality;
  if (fn === "D" && hasSeventh(q)) t += 0.1;
  if (["dim", "dim7", "aug", "7#9", "7b9"].includes(q)) t += 0.1;
  if (triadKind(q) === "sus") t += 0.05;
  return Math.round(Math.min(1, Math.max(0, t)) * 100) / 100;
}

// ─── Key detection ───────────────────────────────────────────────────────────

export interface KeyCandidate {
  tonic: number;
  mode: Mode;
  score: number;
  /** score / (score + best competing score), 0–1. */
  confidence: number;
}

/**
 * Ranks all 24 keys for a list of chords: +2 per diatonic chord (−2 per chord outside), +3 if the last chord is the tonic,
 * +1 if the first is, +3 per V→I cadence, +1 per dominant 7th on V. Unparseable chords are ignored; [] when none parse.
 */
export function detectKey(chords: string[]): KeyCandidate[] {
  const parsed = chords
    .map((name) => ({ name, p: parseChordLoose(name) }))
    .filter((x): x is { name: string; p: ParsedChord } => x.p !== null);
  if (!parsed.length) return [];
  const results: Array<KeyCandidate & { seen: boolean }> = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const mode of ["major", "minor"] as Mode[]) {
      const key: Key = { tonic, mode };
      let score = 0;
      let seen = false;
      parsed.forEach((x, i) => {
        const dia = isDiatonic(x.name, key);
        score += dia ? 2 : -2;
        const isTonic = dia && x.p.root === tonic;
        if (!isTonic) return;
        seen = true;
        if (i === parsed.length - 1) score += 3;
        if (i === 0) score += 1;
        const prev = i > 0 ? parsed[i - 1].p : null;
        if (prev && mod12(prev.root - tonic) === 7 && triadKind(prev.quality) === "major") score += 3;
      });
      // A dominant 7th on the key's V is strong evidence for that key.
      score += parsed.filter((x) => mod12(x.p.root - tonic) === 7 && QUALITIES[x.p.quality].includes(4) && QUALITIES[x.p.quality].includes(10)).length;
      results.push({ tonic, mode, score, confidence: 0, seen });
    }
  }
  results.sort(
    (a, b) =>
      b.score - a.score || Number(b.seen) - Number(a.seen) || (a.mode === b.mode ? 0 : a.mode === "major" ? -1 : 1) || a.tonic - b.tonic,
  );
  return results.map((r, i) => {
    const mine = Math.max(0, r.score);
    const other = Math.max(0, i === 0 ? results[1].score : results[0].score);
    const confidence = mine + other > 0 ? Math.round((mine / (mine + other)) * 100) / 100 : 0;
    return { tonic: r.tonic, mode: r.mode, score: r.score, confidence };
  });
}

/** The 7 diatonic chords of a key (natural minor for minor keys), as triads or sevenths. */
export function diatonicChords(key: Key, sevenths = false): Array<{ chord: string; roman: string; fn: HarmonicFunction }> {
  const scale = key.mode === "minor" ? MINOR_SCALE : MAJOR_SCALE;
  const letter = tonicLetter(key);
  return scale.map((iv, d) => {
    const q = sevenths ? seventhOn(scale, d) : triadOn(scale, d);
    const chord = letterSpell(letter + d, key.tonic + iv, key) + q;
    return { chord, roman: romanNumeral(chord, key), fn: harmonicFunction(chord, key) };
  });
}

// ─── Feelings → substitutions ────────────────────────────────────────────────

/** Feeling ids, in display order. */
export const FEELINGS = [
  "sadder",
  "happier",
  "tenser",
  "calmer",
  "brighter",
  "dark",
  "nostalgic",
  "hopeful",
  "dreamy",
  "romantic",
  "mysterious",
  "epic",
  "heavy",
  "blues",
  "jazz",
  "bossa",
  "surprise",
] as const;
export type FeelingId = (typeof FEELINGS)[number];

export interface Substitution {
  chord: string;
  roman: string;
  /**
   * Text id of the suggestion, "<feeling>.<rule>" ("sadder.borrowedIv"): the UI words its title and
   * explanation, which may mention the key's tonic.
   */
  id: string;
  inKey: boolean;
}

interface SubCtx {
  r: number;
  q: string;
  kind: TriadKind;
  key: Key;
}
type TextId = string | ((c: SubCtx) => string);
interface SubRule {
  /** Offset from the selected chord's root ("chord") or from the key's tonic ("key"). */
  at: "chord" | "key";
  off: number;
  q: string | ((c: SubCtx) => string);
  /** Rule id within its feeling (or a pick between ids, for wording that depends on the chord). */
  id: TextId;
  only?: Mode;
  when?: (c: SubCtx) => boolean;
}
type RuleOpts = Pick<SubRule, "only" | "when">;
const onChord = (off: number, q: SubRule["q"], id: TextId, o: RuleOpts = {}): SubRule => ({ at: "chord", off, q, id, ...o });
const onKey = (off: number, q: SubRule["q"], id: TextId, o: RuleOpts = {}): SubRule => ({ at: "key", off, q, id, ...o });
const MAJ: RuleOpts = { only: "major" };
const MIN: RuleOpts = { only: "minor" };
const isMinorChord = (c: SubCtx): boolean => c.kind === "minor";
const isMajorChord = (c: SubCtx): boolean => c.kind === "major";
const notMinorChord = (c: SubCtx): boolean => c.kind !== "minor" && c.kind !== "dim";
const byThird = (maj: string, min: string) => (c: SubCtx): string => (c.kind === "minor" ? min : maj);

const RULES: Record<FeelingId, SubRule[]> = {
  sadder: [
    onChord(0, "m", "minorVersion", { when: notMinorChord }),
    onChord(9, "m", "relativeMinor", { when: isMajorChord }),
    onKey(5, "m", "borrowedIv", MAJ),
    onKey(9, "m", "viInstead", MAJ),
    onKey(5, "m", "minorIv", MIN),
    onKey(0, "m", "iInstead", MIN),
    onChord(0, "m7", "minorSeventh", { when: isMinorChord }),
  ],
  happier: [
    onChord(0, "", "majorVersion", { when: isMinorChord }),
    onChord(0, "6", "sixth", { when: notMinorChord }),
    onChord(0, byThird("add9", "madd9"), "ninth"),
    onKey(5, "", "IVInstead", MAJ),
    onKey(3, "", "relativeMajor", MIN),
    onKey(5, "", "dorianIV", MIN),
  ],
  tenser: [
    onChord(0, "7", byThird("seventh", "dominant"), { when: (c) => c.kind !== "dim" }),
    onChord(0, "7sus4", "sus7"),
    onKey(11, "dim", "viiDim"),
    onKey(7, "7", "V7", MAJ),
    onKey(7, "7", "V7harmonic", MIN),
  ],
  calmer: [
    onChord(0, "sus2", "sus2"),
    onKey(0, "maj7", "Imaj7", MAJ),
    onKey(4, "m7", "iii7", MAJ),
    onKey(0, "m7", "i7", MIN),
    onKey(3, "maj7", "bIIImaj7", MIN),
  ],
  brighter: [
    onChord(0, "sus2", "sus2"),
    onChord(0, byThird("add9", "madd9"), "ninth"),
    onKey(2, "", "lydianII", MAJ),
    onKey(5, "", "dorianIV", MIN),
  ],
  dark: [
    onKey(1, "", "phrygianII"),
    onChord(0, "dim", "dim"),
    onKey(8, "m", "bvi"),
  ],
  nostalgic: [
    onKey(5, "m", "minorIv", MAJ),
    onKey(5, "m6", "iv6", MIN),
    onChord(0, byThird("maj7", "m7"), byThird("majorSeventh", "minorSeventh")),
    onKey(8, "maj7", "bVImaj7"),
  ],
  hopeful: [
    onKey(5, "add9", "IVadd9", MAJ),
    onKey(3, "add9", "bIIIadd9", MIN),
    onKey(10, "", "bVII"),
    onChord(0, "sus4", "sus4"),
  ],
  dreamy: [
    onKey(2, "", "lydianII", MAJ),
    onKey(5, "", "dorianIV", MIN),
    onChord(0, "sus2", "sus2"),
    onKey(4, "m7", "iii7", MAJ),
    onKey(3, "maj7", "bIIImaj7", MIN),
  ],
  romantic: [
    onChord(0, byThird("maj7", "m7"), byThird("majorSeventh", "minorSeventh")),
    onKey(9, "m7", "vi7", MAJ),
    onKey(3, "maj7", "bIIImaj7", MIN),
    onKey(4, "7", "III7", MAJ),
    onKey(7, "7", "V7", MIN),
  ],
  mysterious: [
    onChord(0, "sus4", "sus4"),
    onChord(0, "aug", "aug"),
    onKey(3, "m", "biii", MAJ),
    onKey(11, "dim7", "viiDim7", MIN),
  ],
  epic: [
    onKey(10, "", "bVIIBorrowed", MAJ),
    onKey(8, "", "bVIBorrowed", MAJ),
    onKey(3, "", "bIIIBorrowed", MAJ),
    onKey(10, "", "bVII", MIN),
    onKey(8, "", "bVI", MIN),
    onKey(0, "", "picardy", MIN),
  ],
  heavy: [
    onChord(0, "5", "powerChord"),
    onKey(1, "5", "bII5"),
    onKey(3, "5", "bIII5"),
  ],
  blues: [
    onChord(0, "7", "dominant"),
    onKey(5, "7", "IV7", MAJ),
    onKey(5, "m7", "iv7", MIN),
    onChord(0, "7#9", "hendrix"),
  ],
  jazz: [
    onChord(0, (c) => (c.kind === "minor" ? "m9" : isDiatonic(spell(c.r) + "maj7", c.key) ? "maj9" : "9"), "ninth"),
    onKey(2, "m7", "ii7", MAJ),
    onKey(2, "m7b5", "iiHalfDim", MIN),
    onChord(0, "13", "thirteenth", { when: notMinorChord }),
  ],
  bossa: [
    onChord(0, byThird("6/9", "m6"), byThird("sixNine", "minorSixth")),
    onChord(0, byThird("9", "m9"), byThird("ninth", "minorNinth")),
    onKey(11, "m7b5", "viiHalfDim", MAJ),
    onKey(2, "m7b5", "iiHalfDim", MIN),
  ],
  surprise: [
    onChord(6, "7", "tritoneSub"),
    onChord(4, "", "chromaticMediant"),
    onKey(3, "", "bIIIBorrowed", MAJ),
    onKey(1, "", "neapolitan", MIN),
  ],
};

/**
 * Up to 3 substitutions for `chordName` in `key` that push toward a feeling (see FEELINGS).
 * Deduped; the original chord is never suggested. [] for an unknown feeling or chord.
 */
export function substitutions(chordName: string, key: Key, feelingId: string): Substitution[] {
  const p = parseChordLoose(chordName);
  const rules = (RULES as Record<string, SubRule[] | undefined>)[feelingId];
  if (!p || !rules) return [];
  const ctx: SubCtx = { r: p.root, q: p.quality, kind: triadKind(p.quality), key };
  const norm = chordName.trim().replace(/♯/g, "#").replace(/♭/g, "b");
  const typed = parseNotePrefix(norm);
  const rootText =
    typed && Math.abs(typed.accidental) <= 1 ? norm[0].toUpperCase() + norm.slice(1, typed.length) : spellInKey(p.root, key);
  const seen = new Set<string>([`${p.root}:${p.quality}`]);
  const out: Substitution[] = [];
  for (const rule of rules) {
    if (out.length >= 3) break;
    if (rule.only && rule.only !== key.mode) continue;
    if (rule.when && !rule.when(ctx)) continue;
    const root = mod12((rule.at === "chord" ? p.root : key.tonic) + rule.off);
    const q = typeof rule.q === "function" ? rule.q(ctx) : rule.q;
    const id = `${root}:${q}`;
    if (seen.has(id)) continue;
    seen.add(id);
    // Same root as the chord being replaced: keep the user's spelling (F stays F even in F# minor).
    const chord = (root === p.root ? rootText : spellInKey(root, key)) + q;
    out.push({
      chord,
      roman: romanNumeral(chord, key),
      id: `${feelingId}.${typeof rule.id === "function" ? rule.id(ctx) : rule.id}`,
      inKey: isDiatonic(chord, key),
    });
  }
  return out;
}

// ─── Modes (brightness) ──────────────────────────────────────────────────────

export interface ModeInfo {
  /** Stable id ("lydian"…): the UI words the mode's name, mood and tip from it. */
  id: string;
  intervals: number[];
}

/** Bright → dark. */
export const MODES: ModeInfo[] = [
  { id: "lydian", intervals: [0, 2, 4, 6, 7, 9, 11] },
  { id: "ionian", intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: "mixolydian", intervals: [0, 2, 4, 5, 7, 9, 10] },
  { id: "dorian", intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: "aeolian", intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: "phrygian", intervals: [0, 1, 3, 5, 7, 8, 10] },
  { id: "locrian", intervals: [0, 1, 3, 5, 6, 8, 10] },
];

/** Index in MODES of the key's own mode (Ionian for major, Aeolian for minor). */
export function modeIndexOf(key: Key): number {
  return key.mode === "minor" ? 4 : 1;
}

/**
 * The key's actual notes that the mode's tip mentions, spelled for the key (G Lydian →
 * { raised4: "C#", II: "A", IV: "C" }). {} for modes whose tip names no notes (Ionian, Aeolian, Locrian).
 * - lydian: raised4 (the defining #4), II (the signature major II), IV (the chord it replaces)
 * - mixolydian: from → to (the 7th lowered a half step)
 * - dorian: IV (the major IV)
 * - phrygian: flat2 (the minor 2nd)
 */
export function modeTipNotes(key: Key, modeIndex: number): Record<string, string> {
  const L = tonicLetter(key);
  const n = (iv: number, deg: number): string => letterSpell(L + deg, key.tonic + iv, key, true);
  switch (modeIndex) {
    case 0:
      return { raised4: n(6, 3), II: n(2, 1), IV: n(5, 3) };
    case 2:
      return { from: n(11, 6), to: n(10, 6) };
    case 3:
      return { IV: n(5, 3) };
    case 5:
      return { flat2: n(1, 1) };
    default:
      return {};
  }
}

function triadOn(scale: number[], d: number): string {
  const r = scale[d];
  const t3 = mod12(scale[(d + 2) % 7] - r);
  const t5 = mod12(scale[(d + 4) % 7] - r);
  if (t3 === 4) return t5 === 8 ? "aug" : "";
  return t5 === 6 ? "dim" : "m";
}

function seventhOn(scale: number[], d: number): string {
  const t = triadOn(scale, d);
  const t7 = mod12(scale[(d + 6) % 7] - scale[d]);
  if (t === "") return t7 === 11 ? "maj7" : "7";
  if (t === "m") return t7 === 10 ? "m7" : "m";
  if (t === "dim") return t7 === 10 ? "m7b5" : "dim7";
  return t;
}

export interface ReharmonizedChord {
  chord: string;
  roman: string;
  changed: boolean;
}

/**
 * Rewrites a progression in another mode with the same tonic, keeping each chord's scale degree.
 * Only degrees whose chord differs between the key's mode and the new one are rewritten (as triads, or
 * diatonic sevenths when the original had a 7th; power chords stay power chords). Chromatic chords are kept.
 */
export function reharmonizeDetailed(chords: string[], key: Key, modeIndex: number): ReharmonizedChord[] {
  const base = key.mode === "minor" ? MINOR_SCALE : MAJOR_SCALE;
  const target = MODES[modeIndex]?.intervals ?? base;
  const L = tonicLetter(key);
  return chords.map((chord) => {
    const p = parseChordLoose(chord);
    if (!p) return { chord, roman: "?", changed: false };
    const d = base.indexOf(mod12(p.root - key.tonic));
    const seventh = hasSeventh(p.quality);
    const shape = (sc: number[]): string => (seventh ? seventhOn(sc, d) : triadOn(sc, d));
    if (d < 0 || (base[d] === target[d] && shape(base) === shape(target))) {
      return { chord, roman: romanNumeral(chord, key), changed: false };
    }
    const root = mod12(key.tonic + target[d]);
    const q = p.quality === "5" ? "5" : shape(target);
    let bassText = "";
    let bass: number | undefined;
    if (p.bass !== undefined) {
      const bd = base.indexOf(mod12(p.bass - key.tonic));
      bass = bd >= 0 ? mod12(key.tonic + target[bd]) : p.bass;
      bassText = "/" + (bd >= 0 ? letterSpell(L + bd, bass, key) : spellInKey(bass, key));
    }
    const name = letterSpell(L + d, root, key) + q + bassText;
    const changed = root !== p.root || q !== p.quality || bass !== p.bass;
    return { chord: name, roman: romanNumeral(name, key), changed };
  });
}

/** Chord names of `chords` rewritten in MODES[modeIndex] (same tonic, same degrees). */
export function reharmonize(chords: string[], key: Key, modeIndex: number): string[] {
  return reharmonizeDetailed(chords, key, modeIndex).map((c) => c.chord);
}

/** The 7 notes of the key's tonic in MODES[modeIndex]; `changed` marks notes that differ from the key's own scale. */
export function modeScale(key: Key, modeIndex: number): Array<{ note: string; changed: boolean }> {
  const base = key.mode === "minor" ? MINOR_SCALE : MAJOR_SCALE;
  const target = MODES[modeIndex]?.intervals ?? base;
  const L = tonicLetter(key);
  return target.map((iv, d) => ({ note: letterSpell(L + d, key.tonic + iv, key, true), changed: iv !== base[d] }));
}

// ─── Progression mood ────────────────────────────────────────────────────────

export type MoodTag =
  | "pop"
  | "optimistic"
  | "emotional"
  | "melancholic"
  | "epic"
  | "rock"
  | "fifties"
  | "nostalgic"
  | "sweet"
  | "jazz"
  | "circular"
  | "sophisticated"
  | "resolved"
  | "dramatic"
  | "cadence"
  | "satisfying"
  | "classic"
  | "dark"
  | "heroic"
  | "soundtrack"
  | "minor"
  | "sad"
  | "introspective"
  | "folk"
  | "blues"
  | "groove"
  | "rockAndRoll"
  | "bright"
  | "suspended"
  | "open"
  | "colorful"
  | "tense"
  | "calm";

export interface ProgressionMood {
  /** Mood tag ids, at most 4. */
  tags: MoodTag[];
  /** Id of the matched pattern ("popAxis", "blues12"…), or null for the generic description. */
  pattern: string | null;
  /** The matched pattern's numerals ("I–V–vi–IV"); null for the blues and when no pattern matched. */
  numerals: string | null;
  /**
   * When no pattern matched: the functions the progression starts and ends on and how many of its
   * chords are outside the key. null when a pattern matched or there are no chords.
   */
  generic: { start: HarmonicFunction; end: HarmonicFunction; borrowed: number } | null;
}

const PATTERNS: Array<{ id: string; seq: string[]; tags: MoodTag[] }> = [
  { id: "popAxis", seq: ["I", "V", "vi", "IV"], tags: ["pop", "optimistic", "emotional"] },
  { id: "popAxisFromVi", seq: ["vi", "IV", "I", "V"], tags: ["pop", "melancholic", "epic"] },
  { id: "popAxisMinor", seq: ["i", "bVI", "bIII", "bVII"], tags: ["melancholic", "epic", "rock"] },
  { id: "doowop", seq: ["I", "vi", "IV", "V"], tags: ["fifties", "nostalgic", "sweet"] },
  { id: "turnaround", seq: ["I", "vi", "ii", "V"], tags: ["jazz", "nostalgic", "circular"] },
  { id: "twoFiveOne", seq: ["ii", "V", "I"], tags: ["jazz", "sophisticated", "resolved"] },
  { id: "twoFiveOneMinor", seq: ["ii", "V", "i"], tags: ["jazz", "dramatic", "resolved"] },
  { id: "perfectCadence", seq: ["IV", "V", "I"], tags: ["resolved", "cadence", "satisfying"] },
  { id: "oneFourFive", seq: ["I", "IV", "V"], tags: ["classic", "resolved", "optimistic"] },
  { id: "minorDescent", seq: ["i", "bVII", "bVI"], tags: ["epic", "dark", "rock"] },
  { id: "minorRise", seq: ["i", "bVI", "bVII"], tags: ["epic", "heroic", "soundtrack"] },
  { id: "minorDrama", seq: ["i", "iv", "V"], tags: ["dramatic", "classic", "minor"] },
  { id: "allMinor", seq: ["i", "iv", "v"], tags: ["sad", "introspective", "folk"] },
];

const join = (seq: string[]): string => seq.join("–");

function containsRun(seq: string[], run: string[], cyclic: boolean): boolean {
  const n = seq.length;
  if (!n || run.length > n) return false;
  const limit = cyclic ? n : n - run.length + 1;
  for (let i = 0; i < limit; i++) {
    if (run.every((r, k) => seq[(i + k) % n] === r)) return true;
  }
  return false;
}

/** Mood tags plus a known pattern (or the data for a generic description) for a progression in a key. */
export function progressionMood(chords: string[], key: Key): ProgressionMood {
  const valid = chords.filter((c) => parseChordLoose(c) !== null);
  if (!valid.length) return { tags: [], pattern: null, numerals: null, generic: null };
  const romans = valid.map((c) => romanCore(c, key));
  const cores = deriveProgression(romans);
  const seqAll: string[] = [];
  for (const r of romans) if (seqAll[seqAll.length - 1] !== r) seqAll.push(r);

  // 12-bar-ish blues: only I, IV, V moving like a blues.
  const dom7 = valid.filter((c) => {
    const p = parseChordLoose(c);
    return !!p && ["7", "9", "13", "7#9"].includes(p.quality);
  }).length;
  if (
    seqAll.length >= 5 &&
    seqAll.every((r) => r === "I" || r === "IV" || r === "V") &&
    (containsRun(seqAll, ["I", "IV", "I", "V"], false) || containsRun(seqAll, ["V", "IV", "I"], false)) &&
    (dom7 >= 1 || containsRun(seqAll, ["I", "IV", "I", "V", "IV", "I"], false))
  ) {
    return { tags: ["blues", "groove", "rockAndRoll"], pattern: "blues12", numerals: null, generic: null };
  }

  const passes: Array<(seq: string[]) => boolean> = [
    (seq) => join(cores) === join(seq),
    (seq) => cores.length === seq.length && containsRun(cores, seq, true),
    (seq) => containsRun(seqAll, seq, false),
    (seq) => cores.length >= seq.length && containsRun(cores, seq, true),
  ];
  for (const pass of passes) {
    const hit = PATTERNS.find((pt) => pass(pt.seq));
    if (hit) return { tags: hit.tags, pattern: hit.id, numerals: join(hit.seq), generic: null };
  }

  // Generic description from the harmonic functions.
  const fns = deriveProgression(valid).map((c) => harmonicFunction(c, key));
  const first = fns[0];
  const last = fns[fns.length - 1];
  const borrowed = fns.filter((f) => f === "borrowed").length;
  const dShare = fns.filter((f) => f === "D").length / fns.length;
  const tags: MoodTag[] = [key.mode === "minor" ? "melancholic" : "bright"];
  if (last === "T") tags.push("resolved");
  else if (last === "D") tags.push("suspended");
  else tags.push("open");
  if (borrowed) tags.push("colorful");
  if (dShare >= 0.4) tags.push("tense");
  else if (!fns.includes("D")) tags.push("calm");
  return { tags: tags.slice(0, 4), pattern: null, numerals: null, generic: { start: first, end: last, borrowed } };
}

// ─── Scales & circle of fifths ───────────────────────────────────────────────

export type ScaleKind =
  | "majorPentatonic"
  | "minorPentatonic"
  | "ionian"
  | "mixolydian"
  | "lydian"
  | "aeolian"
  | "dorian"
  | "harmonicMinor"
  | "blues";

export interface ScaleSuggestion {
  /** Root note, spelled for the key ("G", "Bb"). */
  root: string;
  kind: ScaleKind;
  /** The progression's chord that suggests this scale (the bVII for Mixolydian…), when there is one. */
  because?: string;
}

/** Scales to improvise over the key (G major pentatonic, E minor pentatonic, G major / Ionian…), best first. */
export function scaleSuggestions(key: Key, chords: string[] = []): ScaleSuggestion[] {
  const T = keyTonicName(key);
  const parsed = chords.map((c) => ({ c, p: parseChordLoose(c) }));
  const find = (interval: number, kind: TriadKind): string | null => {
    const hit = parsed.find((x) => x.p && mod12(x.p.root - key.tonic) === interval && triadKind(x.p.quality) === kind);
    return hit ? hit.c : null;
  };
  const dom7 = parsed.filter((x) => x.p && ["7", "9", "13", "7#9"].includes(x.p.quality)).length;
  const out: ScaleSuggestion[] = [];
  if (key.mode === "major") {
    const rel = spellInKey(key.tonic + 9, key);
    out.push({ root: T, kind: "majorPentatonic" }, { root: rel, kind: "minorPentatonic" }, { root: T, kind: "ionian" });
    const bVII = find(10, "major");
    if (bVII) out.push({ root: T, kind: "mixolydian", because: bVII });
    const II = parsed.find((x) => x.p && mod12(x.p.root - key.tonic) === 2 && triadKind(x.p.quality) === "major" && !hasSeventh(x.p.quality));
    if (II) out.push({ root: T, kind: "lydian", because: II.c });
  } else {
    const rel = spellInKey(key.tonic + 3, key);
    out.push({ root: T, kind: "minorPentatonic" }, { root: rel, kind: "majorPentatonic" }, { root: T, kind: "aeolian" });
    const IV = find(5, "major");
    if (IV) out.push({ root: T, kind: "dorian", because: IV });
    const V = find(7, "major");
    if (V) out.push({ root: T, kind: "harmonicMinor", because: V });
  }
  if (dom7 >= 2) out.push({ root: T, kind: "blues" });
  return out;
}

export interface CircleChord {
  name: string;
  pc: number;
  inKey: boolean;
  tonic: boolean;
  inProgression: boolean;
}
export interface CircleEntry {
  /** Position on the circle, 0 = C at the top, clockwise by fifths. */
  index: number;
  major: CircleChord;
  minor: CircleChord;
}

/** Circle of fifths (12 majors + relative minors) with flags for the key and, optionally, a progression. */
export function circleOfFifths(key: Key, chords: string[] = []): CircleEntry[] {
  const parsed = chords.map(parseChordLoose).filter((p): p is NonNullable<typeof p> => p !== null);
  const inProg = (root: number, minor: boolean): boolean =>
    parsed.some((p) => p.root === root && (minor ? triadKind(p.quality) === "minor" : triadKind(p.quality) === "major"));
  const entry = (root: number, minor: boolean): CircleChord => {
    const name = keyName({ tonic: root, mode: minor ? "minor" : "major" });
    return {
      name,
      pc: root,
      inKey: isDiatonic(name, key),
      tonic: key.tonic === root && (key.mode === "minor") === minor,
      inProgression: inProg(root, minor),
    };
  };
  return Array.from({ length: 12 }, (_, index) => {
    const root = mod12(index * 7);
    return { index, major: entry(root, false), minor: entry(mod12(root + 9), true) };
  });
}
