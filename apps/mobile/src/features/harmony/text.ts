/**
 * Words for what the harmony library (src/music/theory.ts) returns as ids: keys, functions, chord
 * origins, moods, scales, modes and substitutions, in the app language. The library stays
 * language-free; components that show these call useTranslation() so they re-render on a change.
 */
import { LETTERS, parseNotePrefix } from "@/music/notes";
import {
  chordOrigin,
  type HarmonicFunction,
  harmonicFunction,
  type Key,
  keyName,
  keyTonicName,
  MODES,
  modeTipNotes,
  type MoodTag,
  type ProgressionMood,
  type ScaleSuggestion,
  type Substitution,
} from "@/music/theory";
import { t } from "i18next";

const FUNCTION_ID: Record<HarmonicFunction, string> = { T: "tonic", SD: "subdominant", D: "dominant", borrowed: "borrowed" };

/** A spelled note in the app language: "Fá#", "Mi♭" in Portuguese; "F#", "E♭" in English. */
export function noteName(name: string): string {
  const p = parseNotePrefix(name);
  if (!p) return name;
  const acc = p.accidental > 0 ? "#".repeat(p.accidental) : "♭".repeat(-p.accidental);
  return t(`harmony.note.${LETTERS[p.letter]}`) + acc;
}

/** "Sol maior" / "G major". */
export function keyLabel(key: Key): string {
  return t(`harmony.key.name.${key.mode}`, { note: noteName(keyTonicName(key)) });
}

/** "Sol maior (G)" / "A minor (Am)". */
export function keyDisplay(key: Key): string {
  return t(`harmony.key.display.${key.mode}`, { note: noteName(keyTonicName(key)), symbol: keyName(key) });
}

/** "maior" / "menor". */
export function modeWord(mode: Key["mode"]): string {
  return t(`harmony.key.mode.${mode}`);
}

/** repouso / afastamento / tensão / emprestado. */
export function functionLabel(fn: HarmonicFunction): string {
  return t(`harmony.function.${FUNCTION_ID[fn]}`);
}

/** Function caption for a chord card: short ("repouso", "V do ii", "emprestado"…) and long (for screen readers). */
export function functionCaption(chord: string, key: Key): { short: string; long: string } {
  const fn = harmonicFunction(chord, key);
  if (fn !== "borrowed") {
    const label = functionLabel(fn);
    return { short: label, long: label };
  }
  const origin = chordOrigin(chord, key);
  if (origin.kind === "secondary") {
    return {
      short: t("harmony.origin.secondaryShort", { target: origin.target }),
      long: t("harmony.origin.secondary", { target: origin.target }),
    };
  }
  if (origin.kind === "borrowed") {
    return {
      short: functionLabel("borrowed"),
      long: t(`harmony.origin.borrowed.${origin.mode}`, { tonic: noteName(keyTonicName(key)) }),
    };
  }
  return { short: t("harmony.origin.chromatic"), long: t("harmony.origin.chromaticLong") };
}

/** baixa / média / alta, for a 0–1 tension. */
export function tensionWord(value: number): string {
  return t(value < 0.35 ? "harmony.tension.low" : value < 0.65 ? "harmony.tension.medium" : "harmony.tension.high");
}

export function moodTag(tag: MoodTag): string {
  return t(`harmony.mood.tag.${tag}`);
}

/** The sentence describing how a progression tends to sound. */
export function moodText(mood: ProgressionMood): string {
  if (mood.pattern) return t(`harmony.pattern.${mood.pattern}`);
  if (!mood.generic) return t("harmony.mood.empty");
  const { start, end, borrowed } = mood.generic;
  const parts = { start: t(`harmony.mood.start.${FUNCTION_ID[start]}`), end: t(`harmony.mood.end.${FUNCTION_ID[end]}`) };
  return borrowed ? t("harmony.mood.genericBorrowed", { ...parts, count: borrowed }) : t("harmony.mood.generic", parts);
}

/** What the matched pattern is called: its numerals ("I–V–vi–IV"), or a name ("12 compassos"); null when none. */
export function moodPatternLabel(mood: ProgressionMood): string | null {
  if (mood.numerals) return mood.numerals;
  return mood.pattern ? t(`harmony.patternLabel.${mood.pattern}`) : null;
}

/** "G maior pentatônica", "G mixolídio (por causa do F)". */
export function scaleName(scale: ScaleSuggestion): string {
  const name = t(`harmony.scale.kind.${scale.kind}`, { root: scale.root });
  return scale.because ? t("harmony.scale.because", { scale: name, chord: scale.because }) : name;
}

export function feelingLabel(id: string): string {
  return t(`harmony.feeling.${id}`);
}

export function substitutionTitle(sub: Substitution): string {
  return t(`harmony.sub.${sub.id}.title`);
}

export function substitutionWhy(sub: Substitution, key: Key): string {
  return t(`harmony.sub.${sub.id}.why`, { tonic: noteName(keyTonicName(key)) });
}

type ModeText = "name" | "plain" | "short" | "mood";

/** MODES[index] wording: name ("Jônio (maior)"), plain ("Jônio"), short (slider label) or mood. */
export function modeText(index: number, field: ModeText): string {
  return t(`harmony.mode.${MODES[index].id}.${field}`);
}

/** The mode's tip, with the key's actual notes filled in ("…4ª aumentada (C#)…" for G). */
export function modeTip(key: Key, index: number): string {
  return t(`harmony.mode.${MODES[index].id}.tip`, modeTipNotes(key, index));
}
