import { parseChordShapes, Song, useObject } from "@/db";
import { type LibraryChord, useChordLibrary } from "@/hooks/useChordLibrary";
import { fretsToString, shapesFor } from "@/music/library";
import { useMemo } from "react";

/**
 * Where a voicing sits on the neck: 0 for an open shape (it rings open
 * strings near the nut, no barre), else the fret it starts on.
 */
export function shapePosition(shape: { frets: number[]; baseFret: number; barre?: { fret: number } | null }): number {
  if (shape.baseFret > 1) return shape.baseFret;
  if (!shape.barre && shape.frets.some((f) => f === 0)) return 0;
  const fretted = shape.frets.filter((f) => f > 0);
  return shape.barre?.fret ?? (fretted.length ? Math.min(...fretted) : 0);
}

/**
 * The voicings a song chose for its chords (`Song.chordShapes`), resolved
 * against the chord library. Live: re-renders when the song's choices or the
 * user's custom chords change.
 *
 * - `shapeFor(name)` — the song's chosen voicing when it still exists in the
 *   library (matched by frets), else the default `lib.byName(name)`.
 * - `chosenFrets(name)` — the chosen frets string ("x35553"), or null when
 *   the song uses the default (or its choice no longer exists).
 *
 * Without a `songId` both just fall back to the library defaults.
 */
export function useSongShapes(songId?: string) {
  const lib = useChordLibrary();
  const song = useObject({ type: Song, primaryKey: songId ?? "", keyPaths: ["chordShapes"] });
  const raw = song?.chordShapes ?? null;

  return useMemo(() => {
    const chosen = parseChordShapes(raw);
    const resolved = new Map<string, LibraryChord | null>();
    const chosenShape = (name: string): LibraryChord | null => {
      const frets = chosen[name];
      if (!frets) return null;
      if (!resolved.has(name)) {
        const match = shapesFor(name, lib.all).find((s) => fretsToString(s.frets) === frets) as LibraryChord | undefined;
        // Keep the song's spelling ("A#") even when the shape is filed as "Bb".
        resolved.set(name, match ? (match.name === name ? match : { ...match, name }) : null);
      }
      return resolved.get(name) ?? null;
    };
    return {
      shapeFor: (name: string): LibraryChord | null => chosenShape(name) ?? lib.byName(name),
      chosenFrets: (name: string): string | null => (chosenShape(name) ? chosen[name] : null),
    };
  }, [raw, lib]);
}
