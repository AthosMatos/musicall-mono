/**
 * Shared data for the Harmonia screens (Raio-X, Mudar sentimento, Brilho / modo):
 * one section of the song's sheet, its chord progression and the key it is read in.
 */
import { Song, type SongPart, useObject, useProfile } from "@/db";
import { usePartSheet } from "@/hooks/useSongParts";
import { sectionName } from "@/i18n/labels";
import { stopPreview } from "@/media/preview-sound";
import { parseChordLoose } from "@/music/chords";
import { chordsInOrder, parseSheet, type Section, type SectionType, type Sheet } from "@/music/markup";
import { deriveProgression } from "@/music/progression";
import { detectKey, type Key, type KeyCandidate, parseKey } from "@/music/theory";
import type { Href } from "expo-router";
import { t } from "i18next";
import { useEffect, useMemo, useState } from "react";

export type HarmonyScreen = "harmony" | "harmony-mutate" | "harmony-modes";

/** Link to one of the Harmonia screens for a section of a song. */
export function harmonyHref(screen: HarmonyScreen, songId: string, section: number): Href {
  return `/song/${encodeURIComponent(songId)}/${screen}?section=${section}` as Href;
}

/** A section's progression: recognizable chords in reading order, reduced to the repeating cycle. */
export function sectionProgression(section: Section | null | undefined): string[] {
  if (!section) return [];
  return deriveProgression(chordsInOrder(section).filter((c) => parseChordLoose(c) !== null));
}

export type SectionGender = "m" | "f" | "none";

// Grammatical gender of the default section names in Portuguese ("o Verso", "a Ponte"); "none" → no
// article, the name in quotes. Picks the variant of the "in / of / the section" phrases.
const GENDER: Record<SectionType, SectionGender> = {
  intro: "f",
  pre: "m",
  chorus: "m",
  verse: "m",
  bridge: "f",
  solo: "m",
  outro: "m",
  other: "none",
};

export function sectionGender(section: Section): SectionGender {
  return GENDER[section.type];
}

/** "no Verso", "na Ponte", "em “Interlúdio”" / "in the Verse". */
export function inSection(section: Section): string {
  return t(`harmony.section.in.${sectionGender(section)}`, { name: sectionName(section) });
}

/** "do Verso", "da Ponte", "de “Interlúdio”" / "of the Verse". */
export function ofSection(section: Section): string {
  return t(`harmony.section.of.${sectionGender(section)}`, { name: sectionName(section) });
}

/** "o Verso", "a Ponte", "“Interlúdio”" / "the Verse". */
export function theSection(section: Section): string {
  return t(`harmony.section.the.${sectionGender(section)}`, { name: sectionName(section) });
}

const sameKey = (a: Key, b: Key): boolean => a.tonic === b.tonic && a.mode === b.mode;

export interface HarmonySection {
  song: Song | null;
  /** The sheet markup as stored (the source for Undo). */
  text: string;
  sheet: Sheet;
  /** Index into sheet.sections, -1 when the sheet has no sections. */
  sectionIdx: number;
  section: Section | null;
  /** Display name in the app language ("Verso", "Refrão 2"…). */
  name: string;
  /** The section's progression (recognizable chords only, one cycle). */
  chords: string[];
  /** detectKey ranking of the progression. */
  ranking: KeyCandidate[];
  /** Key used for the analysis: the song's own key when set, else the best detected one. */
  key: Key | null;
  keySource: "song" | "detected" | null;
  /** detectKey confidence for `key` (0–1). */
  confidence: number;
  /** Other plausible keys from the ranking (excluding `key`). */
  alternatives: KeyCandidate[];
  sheetPart: SongPart | null;
  /** The user's preview sound (INSTRUMENTS id). */
  instrument: string;
  /** Sections that have chords, for switching. */
  sectionsWithChords: { index: number; name: string }[];
}

/**
 * Loads one section of the song (`sectionParam` = index into the parsed sheet's sections; default the
 * first section with chords) and analyses its key. `stableKey` keeps the key found on the first render,
 * so screens that rewrite the chords keep reading them in the same key.
 */
export function useHarmonySection(songId: string, sectionParam?: string, opts: { stableKey?: boolean } = {}): HarmonySection {
  const song = useObject(Song, songId);
  // The selected part's Sheet (the main part's when it has none).
  const { text, part: sheetPart } = usePartSheet(songId);
  const profile = useProfile();

  const sheet = useMemo(() => parseSheet(text), [text]);

  const withChords = useMemo(
    () => sheet.sections.flatMap((s, index) => (sectionProgression(s).length > 0 ? [index] : [])),
    [sheet],
  );
  // Names follow the app language, so they are not memoized with the sheet.
  const sectionsWithChords = withChords.map((index) => ({ index, name: sectionName(sheet.sections[index]) }));

  const requested = sectionParam != null && /^\d+$/.test(sectionParam) ? parseInt(sectionParam, 10) : NaN;
  const sectionIdx =
    Number.isInteger(requested) && requested >= 0 && requested < sheet.sections.length
      ? requested
      : (sectionsWithChords[0]?.index ?? (sheet.sections.length ? 0 : -1));
  const section = sectionIdx >= 0 ? sheet.sections[sectionIdx] : null;

  const chords = useMemo(() => sectionProgression(section), [section]);
  const ranking = useMemo(() => detectKey(chords), [chords]);

  const songKey = parseKey(song?.key);
  const liveKey: Key | null = chords.length ? (songKey ?? (ranking[0] ? { tonic: ranking[0].tonic, mode: ranking[0].mode } : null)) : null;
  const [firstKey] = useState<Key | null>(liveKey);
  const key = opts.stableKey ? (firstKey ?? liveKey) : liveKey;
  const keySource: HarmonySection["keySource"] = key ? (songKey && sameKey(songKey, key) ? "song" : "detected") : null;

  const confidence = key ? (ranking.find((c) => sameKey(c, key))?.confidence ?? 0) : 0;
  const alternatives = key ? ranking.filter((c) => !sameKey(c, key) && c.score > 0).slice(0, 2) : [];

  // Leaving the screen stops whatever preview is playing.
  useEffect(() => () => void stopPreview(), []);

  return {
    song,
    text,
    sheet,
    sectionIdx,
    section,
    name: section ? sectionName(section) : "",
    chords,
    ranking,
    key,
    keySource,
    confidence,
    alternatives,
    sheetPart,
    instrument: profile?.previewSound || "acoustic",
    sectionsWithChords,
  };
}
