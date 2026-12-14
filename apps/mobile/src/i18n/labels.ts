/**
 * Display names that depend on the app language.
 *
 * A section's label in the sheet markup is song data and is never rewritten
 * here. When that label is only a section type's default name (in any
 * language the app ships, e.g. "Verso" or "Chorus"), it is shown as the type's
 * name in the current language instead; any other label is shown as written.
 */
import type { SectionType } from "@/music/markup";
import { t } from "i18next";
import en from "./locales/en.json";
import pt from "./locales/pt.json";

/** The section type's name in the current app language. */
export function sectionTypeName(type: SectionType): string {
  return t(`sectionType.${type}`);
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Every shipped language's default name for each type, folded for comparison. */
const DEFAULT_NAMES: Record<string, Set<string>> = {};
for (const dict of [pt.sectionType, en.sectionType] as Record<string, string>[]) {
  for (const [type, name] of Object.entries(dict)) {
    (DEFAULT_NAMES[type] ??= new Set()).add(fold(name));
  }
}

/** True when `label` is just a default name of `type` (e.g. "Refrão" for chorus). */
export function isDefaultSectionLabel(label: string, type: SectionType): boolean {
  return DEFAULT_NAMES[type]?.has(fold(label)) ?? false;
}

/** How to show a section's name: its own label, or the type's name in the app language. */
export function sectionName(section: { label?: string | null; type: SectionType }): string {
  const label = section.label?.trim();
  if (!label || isDefaultSectionLabel(label, section.type)) return sectionTypeName(section.type);
  return label;
}

/** A tuning preset's name in the app language (the stored value is its id). */
export function tuningName(tuning: { id: string; name: string }): string {
  return t(`chordTools.tuning.${tuning.id}`, { defaultValue: tuning.name });
}
