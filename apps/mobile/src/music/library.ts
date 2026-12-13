// Built-in chord shape library (open shapes + movable E/A-shape barre chords) and search.

import { parseChord } from "./chords";
import { mod12, NOTE_COMMON, parseNotePrefix } from "./notes";

export interface Barre {
  fret: number;
  /** String indexes, 0 = low E. */
  from: number;
  to: number;
}

export type ChordShape = {
  name: string;
  /** 6 strings low E → high e; -1 muted, 0 open. Barred positions are included. */
  frets: number[];
  barre?: Barre;
  /** First fret shown in the diagram. */
  baseFret: number;
  builtIn: boolean;
};

/** "x32010" / "x 3 2 0 1 0" / "8-10-10-9-8-8" → frets. Returns null unless there are exactly 6 positions. */
export function parseFrets(text: string): number[] | null {
  const t = text.trim();
  const tokens = /[\s,\-]/.test(t) ? t.split(/[\s,\-]+/).filter(Boolean) : t.split("");
  if (tokens.length !== 6) return null;
  const out: number[] = [];
  for (const tok of tokens) {
    if (/^[xX]$/.test(tok)) out.push(-1);
    else if (/^\d{1,2}$/.test(tok)) out.push(Number(tok));
    else return null;
  }
  return out;
}

/** Frets → "x32010", or space-separated when any fret is ≥ 10. */
export function fretsToString(frets: number[]): string {
  const parts = frets.map((f) => (f < 0 ? "x" : String(f)));
  return frets.some((f) => f >= 10) ? parts.join(" ") : parts.join("");
}

/** Barre fret when the shape reaches past the 4th fret, else the lowest fretted note; 1 for shapes near the nut. */
export function computeBaseFret(frets: number[], barre?: { fret: number } | null): number {
  const nums = frets.filter((f) => f > 0);
  const max = nums.length ? Math.max(...nums) : 0;
  if (max <= 4) return 1;
  return barre ? barre.fret : Math.min(...nums);
}

export function makeShape(name: string, frets: number[], barre?: Barre, builtIn = false): ChordShape {
  const shape: ChordShape = { name, frets: frets.slice(), baseFret: computeBaseFret(frets, barre), builtIn };
  if (barre) shape.barre = { ...barre };
  return shape;
}

/** Stable identity for a shape (name + frets). */
export function shapeKey(shape: { name: string; frets: number[] }): string {
  return shape.name + ":" + shape.frets.join(",");
}

// Open shapes, grouped by root pitch class.
const OPEN: Array<[string, string]> = [
  ["C", "x32010"],
  ["Cmaj7", "x32000"],
  ["C7", "x32310"],
  ["Cadd9", "x32030"],
  ["C/G", "332010"],
  ["D", "xx0232"],
  ["Dm", "xx0231"],
  ["D7", "xx0212"],
  ["Dmaj7", "xx0222"],
  ["Dm7", "xx0211"],
  ["Dsus2", "xx0230"],
  ["Dsus4", "xx0233"],
  ["D/F#", "200232"],
  ["E", "022100"],
  ["Em", "022000"],
  ["E7", "020100"],
  ["Em7", "020000"],
  ["Emaj7", "021100"],
  ["Esus4", "022200"],
  ["Fmaj7", "xx3210"],
  ["G", "320003"],
  ["G7", "320001"],
  ["Gmaj7", "320002"],
  ["G6", "320000"],
  ["G/B", "x20003"],
  ["A", "x02220"],
  ["Am", "x02210"],
  ["A7", "x02020"],
  ["Am7", "x02010"],
  ["Amaj7", "x02120"],
  ["Asus2", "x02200"],
  ["Asus4", "x02230"],
  ["B7", "x21202"],
];

// Movable shapes relative to the barre fret (-1 muted). E-shape: root on the 6th string; A-shape: on the 5th.
const E_SHAPES: Array<[string, number[]]> = [
  ["", [0, 2, 2, 1, 0, 0]],
  ["m", [0, 2, 2, 0, 0, 0]],
  ["7", [0, 2, 0, 1, 0, 0]],
  ["m7", [0, 2, 0, 0, 0, 0]],
  ["maj7", [0, 2, 1, 1, 0, 0]],
  ["sus4", [0, 2, 2, 2, 0, 0]],
  ["5", [0, 2, 2, -1, -1, -1]],
];
const A_SHAPES: Array<[string, number[]]> = [
  ["", [-1, 0, 2, 2, 2, 0]],
  ["m", [-1, 0, 2, 2, 1, 0]],
  ["7", [-1, 0, 2, 0, 2, 0]],
  ["m7", [-1, 0, 2, 0, 1, 0]],
  ["maj7", [-1, 0, 2, 1, 2, 0]],
  ["sus2", [-1, 0, 2, 2, 0, 0]],
  ["sus4", [-1, 0, 2, 2, 3, 0]],
  ["5", [-1, 0, 2, 2, -1, -1]],
];

let cache: ChordShape[] | null = null;

/** ~200 deduped built-in shapes, grouped by root (C → B): open shapes first, then E/A shapes by fret. */
export function builtInChords(): ChordShape[] {
  if (cache) return cache.map(cloneShape);
  const list: ChordShape[] = [];
  for (let root = 0; root < 12; root++) {
    for (const [name, frets] of OPEN) {
      const p = parseChord(name);
      if (p && p.root === root) list.push(makeShape(name, parseFrets(frets) ?? [], undefined, true));
    }
    const sets: Array<[Array<[string, number[]]>, number, number]> = [
      [E_SHAPES, mod12(root - 4), 0],
      [A_SHAPES, mod12(root - 9), 1],
    ];
    sets.sort((a, b) => a[1] - b[1]);
    for (const [set, fret, from] of sets) {
      for (const [q, rel] of set) {
        const frets = rel.map((f) => (f < 0 ? -1 : f + fret));
        const barre = fret > 0 && q !== "5" ? { fret, from, to: 5 } : undefined;
        list.push(makeShape(NOTE_COMMON[root] + q, frets, barre, true));
      }
    }
  }
  const seen = new Set<string>();
  cache = list.filter((s) => {
    const k = shapeKey(s);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return cache.map(cloneShape);
}

function cloneShape(s: ChordShape): ChordShape {
  const c: ChordShape = { name: s.name, frets: s.frets.slice(), baseFret: s.baseFret, builtIn: s.builtIn };
  if (s.barre) c.barre = { ...s.barre };
  return c;
}

/**
 * Case-insensitive prefix search on chord names; enharmonic roots also match ("A#m" finds "Bbm").
 * Ranking: exact name first, then chords on the typed root, then major chords, then list order.
 */
export function searchChords(query: string, list: ChordShape[]): ChordShape[] {
  const q = query.trim();
  if (!q) return list.slice();
  const ql = q.toLowerCase();
  const qRoot = parseNotePrefix(q.replace(/♯/g, "#").replace(/♭/g, "b"));
  const qRest = qRoot ? q.slice(qRoot.length).toLowerCase() : "";
  const scored: Array<{ s: ChordShape; rank: number; i: number }> = [];
  list.forEach((s, i) => {
    const nl = s.name.toLowerCase();
    const root = parseNotePrefix(s.name);
    const rest = root ? s.name.slice(root.length).toLowerCase() : nl;
    const sameRoot = !!qRoot && !!root && root.pc === qRoot.pc;
    const prefix = nl.startsWith(ql) || (sameRoot && rest.startsWith(qRest));
    if (!prefix) return;
    const exact = nl === ql || (sameRoot && rest === qRest);
    const p = parseChord(s.name);
    const major = !!p && p.quality === "" && p.bass === undefined;
    const rank = (exact ? 0 : 4) + (sameRoot || !qRoot ? 0 : 2) + (major ? 0 : 1);
    scored.push({ s, rank, i });
  });
  scored.sort((a, b) => a.rank - b.rank || a.i - b.i);
  return scored.map((x) => x.s);
}

/** Shapes whose chord is the same as `name` (enharmonics included: "A#" finds "Bb"). */
export function shapesFor(name: string, list: ChordShape[]): ChordShape[] {
  const p = parseChord(name);
  if (!p) return [];
  return list.filter((s) => {
    const sp = parseChord(s.name);
    return !!sp && sp.root === p.root && sp.quality === p.quality && sp.bass === p.bass;
  });
}

/** Sounding pitch class per string (null when muted), low → high. */
export function shapeNotes(shape: { frets: number[] }, tuningMidi: number[], capo = 0): Array<number | null> {
  return shape.frets.map((f, s) => (f < 0 ? null : mod12(tuningMidi[s] + capo + f)));
}
