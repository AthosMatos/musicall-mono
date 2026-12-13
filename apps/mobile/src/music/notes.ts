// Pitch classes, note spelling and guitar tunings.
// Pitch classes are integers 0–11 with C = 0.

export const NOTE_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const NOTE_FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
/** Spelling used when there is no key context: sharps, except the conventional Eb, Ab and Bb. */
export const NOTE_COMMON = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

/** Natural letters in order, and their pitch classes. */
export const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
export const LETTER_PCS = [0, 2, 4, 5, 7, 9, 11];
const LETTERS_PT = ["Dó", "Ré", "Mi", "Fá", "Sol", "Lá", "Si"];

export function mod12(n: number): number {
  return ((n % 12) + 12) % 12;
}

export function transposePc(pc: number, semitones: number): number {
  return mod12(pc + semitones);
}

export interface NotePrefix {
  pc: number;
  /** Index into LETTERS. */
  letter: number;
  /** -2..2, flats negative. */
  accidental: number;
  /** Characters consumed from the input. */
  length: number;
}

/**
 * Reads a note name at the start of `text` (letter case-insensitive, then #, b, ♯ or ♭, up to two).
 * Returns null when the text does not start with a note letter.
 */
export function parseNotePrefix(text: string): NotePrefix | null {
  if (!text) return null;
  const letter = LETTERS.indexOf(text[0].toUpperCase());
  if (letter < 0) return null;
  let acc = 0;
  let i = 1;
  while (i < text.length && i <= 2) {
    const ch = text[i];
    if (ch === "#" || ch === "♯") acc++;
    else if (ch === "b" || ch === "♭") acc--;
    else break;
    i++;
  }
  return { pc: mod12(LETTER_PCS[letter] + acc), letter, accidental: acc, length: i };
}

/** Parses a full note name ("C", "C#", "Db", "E#", "Cb", "bb"…) into a pitch class, or null. */
export function pc(name: string): number | null {
  const t = name.trim();
  const p = parseNotePrefix(t);
  return p && p.length === t.length ? p.pc : null;
}

/**
 * Spells a pitch class. `true` → flats, `false` → sharps,
 * omitted → common spelling (C#, Eb, F#, Ab, Bb).
 */
export function spell(pitch: number, preferFlats?: boolean): string {
  const p = mod12(pitch);
  if (preferFlats === true) return NOTE_FLAT[p];
  if (preferFlats === false) return NOTE_SHARP[p];
  return NOTE_COMMON[p];
}

/**
 * Spells `pitch` using a given letter (index into LETTERS), e.g. letter F + pc 6 → "F#",
 * letter G + pc 6 → "Gb". Returns null if it would need more than a double accidental.
 */
export function spellWithLetter(letter: number, pitch: number): string | null {
  const l = ((letter % 7) + 7) % 7;
  const diff = mod12(pitch - LETTER_PCS[l]);
  const acc = diff === 0 ? "" : diff === 1 ? "#" : diff === 2 ? "##" : diff === 11 ? "b" : diff === 10 ? "bb" : null;
  return acc === null ? null : LETTERS[l] + acc;
}

/** Whether a key is conventionally written with flats. */
export function keyPrefersFlats(tonic: number, minor: boolean): boolean {
  const t = mod12(tonic);
  if (minor) return [2, 7, 0, 5, 10, 3].includes(t); // Dm Gm Cm Fm Bbm Ebm
  return [5, 10, 3, 8, 1].includes(t); // F Bb Eb Ab Db
}

/** Translates a spelled note ("F#", "Eb") to Portuguese solfège ("Fá#", "Mi♭"). */
export function notePt(name: string): string {
  const p = parseNotePrefix(name);
  if (!p) return name;
  const acc = p.accidental > 0 ? "#".repeat(p.accidental) : "♭".repeat(-p.accidental);
  return LETTERS_PT[p.letter] + acc;
}

/** MIDI number → "E2" style name (C4 = 60). */
export function midiToName(midi: number, preferFlats?: boolean): string {
  return spell(midi, preferFlats) + (Math.floor(midi / 12) - 1);
}

export interface Tuning {
  id: string;
  /** PT-BR display name. */
  name: string;
  /** Pitch classes, low string → high string. */
  notes: number[];
  /** MIDI numbers, low string → high string. */
  midi: number[];
  /** Spelled open-string names, low → high. */
  strings: string[];
}

function tuning(id: string, name: string, strings: string[], midi: number[]): Tuning {
  return { id, name, strings, midi, notes: midi.map(mod12) };
}

export const TUNINGS: Tuning[] = [
  tuning("standard", "Padrão", ["E", "A", "D", "G", "B", "E"], [40, 45, 50, 55, 59, 64]),
  tuning("drop-d", "Drop D", ["D", "A", "D", "G", "B", "E"], [38, 45, 50, 55, 59, 64]),
  tuning("half-down", "Meio tom abaixo", ["Eb", "Ab", "Db", "Gb", "Bb", "Eb"], [39, 44, 49, 54, 58, 63]),
  tuning("whole-down", "Um tom abaixo", ["D", "G", "C", "F", "A", "D"], [38, 43, 48, 53, 57, 62]),
  tuning("drop-c", "Drop C", ["C", "G", "C", "F", "A", "D"], [36, 43, 48, 53, 57, 62]),
  tuning("dadgad", "DADGAD", ["D", "A", "D", "G", "A", "D"], [38, 45, 50, 55, 57, 62]),
  tuning("open-g", "Open G", ["D", "G", "D", "G", "B", "D"], [38, 43, 50, 55, 59, 62]),
  tuning("open-d", "Open D", ["D", "A", "D", "F#", "A", "D"], [38, 45, 50, 54, 57, 62]),
];

export const DEFAULT_TUNING_ID = "standard";
export const STANDARD_TUNING: Tuning = TUNINGS[0];

/** Tuning by id, falling back to standard. */
export function getTuning(id: string | null | undefined): Tuning {
  return TUNINGS.find((t) => t.id === id) ?? STANDARD_TUNING;
}

/** Open-string labels low → high, with the top string lowercased when it repeats the bottom one (E…e). */
export function tuningStringNames(t: Tuning): string[] {
  return t.strings.map((s, i) => (i === t.strings.length - 1 && t.notes[i] === t.notes[0] ? s.toLowerCase() : s));
}

/** "E A D G B E" style label. */
export function tuningLabel(t: Tuning): string {
  return t.strings.join(" ");
}
