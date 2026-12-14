// Chord detection from a fretboard shape.

import { QUALITIES, QUALITY_OPTIONAL, QUALITY_ORDER, chordName } from "./chords";
import { mod12, STANDARD_TUNING } from "./notes";

export interface BarreInput {
  fret: number;
  /** First string covered (0 = low E). */
  from: number;
  /** Last string covered; defaults to the high e. */
  to?: number;
}

export interface ChordCandidate {
  name: string;
  root: number;
  quality: string;
  /** Lowest sounding pitch class. */
  bass: number;
  isRootPosition: boolean;
  /** False when matched only by leaving out an optional tone (e.g. the 5th). */
  exact: boolean;
}

/**
 * Frets actually sounding once the barre is applied: the barre covers strings ≥ from (≤ to)
 * whose own fret is lower than the barre fret. Muted strings stay muted.
 */
export function effectiveFrets(frets: number[], barre: BarreInput | null | undefined): number[] {
  return frets.map((f, s) => {
    if (f < 0 || !barre) return f;
    const to = barre.to ?? frets.length - 1;
    return s >= barre.from && s <= to && f < barre.fret ? barre.fret : f;
  });
}

/** Sounding pitch classes low → high (null when muted). */
export function soundingPcs(frets: number[], barre: BarreInput | null | undefined, tuning: number[], capo = 0): Array<number | null> {
  return effectiveFrets(frets, barre).map((f, s) => (f < 0 ? null : mod12(tuning[s] + capo + f)));
}

const key = (ivs: number[]): string => ivs.slice().sort((a, b) => a - b).join(",");

/**
 * Ranked chord names for a fretboard shape. `tuning` = open-string pitch classes low → high.
 * Exact pitch-class-set matches against QUALITIES; root position first, slash names when the bass is not the root.
 * When nothing matches exactly, voicings that omit an optional tone (usually the 5th) are tried.
 */
export function detectChord(
  frets: number[],
  barre: BarreInput | null,
  tuning: number[] = STANDARD_TUNING.notes,
  capo = 0,
  preferFlats?: boolean,
): ChordCandidate[] {
  const played = soundingPcs(frets, barre, tuning, capo).filter((p): p is number => p !== null);
  if (!played.length) return [];
  const bass = played[0];
  const pcs = Array.from(new Set(played));
  const roots = [bass, ...pcs.filter((p) => p !== bass)];

  const match = (allowOmit: boolean): ChordCandidate[] => {
    const found: Array<ChordCandidate & { order: number }> = [];
    for (const r of roots) {
      const have = key(pcs.map((p) => mod12(p - r)));
      QUALITY_ORDER.forEach((q, order) => {
        const full = QUALITIES[q];
        let ok = key(full) === have;
        if (!ok && allowOmit && QUALITY_OPTIONAL[q].length) {
          const reduced = full.filter((iv) => !QUALITY_OPTIONAL[q].includes(iv));
          // Every chord tone present must belong to the quality, and every non-optional tone must be there.
          const set = have.split(",").map(Number);
          ok = set.every((iv) => full.includes(iv)) && reduced.every((iv) => set.includes(iv)) && set.length >= 3;
        }
        if (ok) {
          found.push({
            name: chordName(r, q, r === bass ? undefined : bass, preferFlats),
            root: r,
            quality: q,
            bass,
            isRootPosition: r === bass,
            exact: !allowOmit,
            order,
          });
        }
      });
    }
    found.sort((a, b) => Number(b.isRootPosition) - Number(a.isRootPosition) || a.order - b.order);
    return found.map(({ order: _order, ...c }) => c);
  };

  const exact = match(false);
  return exact.length ? exact : match(true);
}
