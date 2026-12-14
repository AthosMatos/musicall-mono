import { CustomChord, useProfile, useQuery } from "@/db";
import { builtInChords, type ChordShape } from "@/music/library";
import { useMemo } from "react";

const BUILT_IN = builtInChords();

export interface LibraryChord extends ChordShape {
  /** Present for the user's own chords (deletable). */
  customId?: string;
}

/**
 * The chord library: ~190 built-in shapes plus the user's own, minus the
 * built-ins the user hid. `byName` returns the first (most common) voicing.
 */
export function useChordLibrary() {
  const custom = useQuery({ type: CustomChord, query: (c) => c.sorted("createdAt") });
  const profile = useProfile();
  const hiddenKey = profile ? [...profile.hiddenChords].join("|") : "";

  return useMemo(() => {
    const hidden = new Set(hiddenKey ? hiddenKey.split("|") : []);
    const mine: LibraryChord[] = custom.map((c) => {
      const frets = c.frets.split(",").map((n) => parseInt(n, 10));
      const fretted = frets.filter((f) => f > 0);
      const max = fretted.length ? Math.max(...fretted) : 0;
      const barre = c.barreFret != null && c.barreFrom != null ? { fret: c.barreFret, from: c.barreFrom, to: 5 } : undefined;
      return {
        name: c.name,
        frets,
        barre,
        baseFret: max > 4 ? (barre?.fret ?? Math.min(...fretted)) : 1,
        builtIn: false,
        customId: c.id,
      };
    });
    const builtIn = BUILT_IN.filter((c) => !hidden.has(c.name));
    const all: LibraryChord[] = [...mine, ...builtIn];
    const first = new Map<string, LibraryChord>();
    for (const c of all) if (!first.has(c.name)) first.set(c.name, c);
    return {
      all,
      mine,
      builtIn,
      hidden,
      byName: (name: string) => first.get(name) ?? null,
    };
  }, [custom, hiddenKey]);
}
