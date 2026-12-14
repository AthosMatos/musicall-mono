/**
 * Pure helpers for the Tab screens: reading stored tabs (neck-built JSON or
 * v1 free text), laying a tab out as display columns under another capo, and
 * the few colours the mockups use that are not design tokens.
 */
import { tuningName } from "@/i18n/labels";
import { getTuning, mod12, spell, type Tuning, tuningStringNames } from "@/music/notes";
import { adaptTab, isBar, parseAsciiTab, soundingNote, type TabData, type TabEvent, type TabNote, tabToAscii } from "@/music/tab";
import type { Href } from "expo-router";
import { t } from "i18next";

/** Mockup colours that have no token (same literals the fretboard and PiP use). */
export const tabColors = {
  /** Fret wire / bar line. */
  wire: "#5a4d3e",
  /** String line behind the fret numbers. */
  string: "#4a4036",
  /** Light amber for the sounding note and live previews. */
  noteAmber: "#f2c06c",
  /** PiP / floating card background. */
  card: "#241e16",
  /** Capo badge text when a capo is on. */
  capoInk: "#f0b9a6",
  capoBg: "rgba(194,94,68,0.16)",
  /** "Junto" toggle when on. */
  toggleOnBg: "#3a2e17",
  /** "Notas reais" switch when on. */
  notesOnBorder: "#4a3b22",
  notesOnBg: "rgba(207,155,63,0.12)",
  switchOff: "#3a3229",
} as const;

/** Highest fret the builder lets you write. */
export const MAX_FRET = 24;

const isNote = (n: unknown): n is TabNote =>
  !!n &&
  typeof n === "object" &&
  typeof (n as TabNote).s === "number" &&
  typeof (n as TabNote).f === "number" &&
  (n as TabNote).s >= 0 &&
  (n as TabNote).s <= 5;

/** Parses the stored `Tablature.data` JSON, or null when absent or malformed. */
export function readTabData(json: string | null | undefined): TabData | null {
  if (!json) return null;
  try {
    const v: unknown = JSON.parse(json);
    if (!v || typeof v !== "object") return null;
    const o = v as Record<string, unknown>;
    if (!Array.isArray(o.events)) return null;
    const events: TabEvent[] = [];
    for (const raw of o.events as unknown[]) {
      if (!raw || typeof raw !== "object") return null;
      const e = raw as Record<string, unknown>;
      if (e.bar === true) {
        events.push({ bar: true });
        continue;
      }
      if (!Array.isArray(e.notes)) return null;
      const notes = (e.notes as unknown[]).filter(isNote).map((n) => ({ s: n.s, f: n.f }));
      events.push({ notes, gap: typeof e.gap === "number" && e.gap >= 0 ? e.gap : 2 });
    }
    return {
      events,
      writtenCapo: typeof o.writtenCapo === "number" ? o.writtenCapo : 0,
      tuningId: typeof o.tuningId === "string" ? o.tuningId : "standard",
    };
  } catch {
    return null;
  }
}

/**
 * How a stored tab can be shown:
 * - `data`: built on the neck (structured JSON);
 * - `parsed`: v1 free text that `parseAsciiTab` could read — shown as a grid, the text stays untouched;
 * - `text`: free text we can't read — shown as-is, never dropped.
 */
export type TabSource = { kind: "data"; data: TabData } | { kind: "parsed"; data: TabData } | { kind: "text" };

export function tabSource(tab: { data: string | null; content: string; writtenCapo: number }): TabSource {
  const data = readTabData(tab.data);
  if (data) return { kind: "data", data };
  const parsed = parseAsciiTab(tab.content ?? "");
  if (parsed) return { kind: "parsed", data: { ...parsed, writtenCapo: parsed.writtenCapo || tab.writtenCapo || 0 } };
  return { kind: "text" };
}

/** Whether a tab is listed under `partId`. v1 tabs (no part) and orphans go under the first part. */
export function belongsToPart(tab: { partId: string | null }, partId: string, parts: readonly { id: string }[]): boolean {
  if (tab.partId === partId) return true;
  const orphan = tab.partId == null || !parts.some((p) => p.id === tab.partId);
  return orphan && parts[0]?.id === partId;
}

/** Route of the neck builder. Typed routes regenerate on `expo start`, hence the cast. */
export function tabBuilderHref(songId: string, partId: string, tabId?: string): Href {
  const q = `part=${encodeURIComponent(partId)}${tabId ? `&tab=${encodeURIComponent(tabId)}` : ""}`;
  return `/song/${songId}/tab-builder?${q}` as Href;
}

/** ASCII kept in `Tablature.content` (high e first, one line per string). */
export function tabContent(data: TabData): string {
  return tabToAscii(data, tuningStringNames(getTuning(data.tuningId))).join("\n");
}

/** "Padrão · EADGBE". */
export function tuningChipLabel(t: Tuning): string {
  return `${tuningName(t)} · ${t.strings.join("")}`;
}

/** "sem capo" / "capo 2ª". */
export function capoText(capo: number, capital = false): string {
  if (capo <= 0) return t(capital ? "tabTools.capo.noneCap" : "tabTools.capo.none");
  return t(capital ? "tabTools.capo.labelCap" : "tabTools.capo.label", { n: capo });
}

/** Open-string notes high e → low E with a capo on (the labels left of the grid). */
export function openNotesHighFirst(tuning: Tuning, capo: number): string[] {
  return [5, 4, 3, 2, 1, 0].map((s) => spell(mod12(tuning.midi[s] + capo)));
}

export interface GridCell {
  /** Fret to play under the display capo, or "×" when it falls below the capo. */
  fret: string;
  below: boolean;
  /** Note that actually sounds (same whatever the capo). */
  note: string;
}

export type GridColumn =
  | { key: string; bar: true }
  | { key: string; bar?: false; cells: (GridCell | null)[]; minWidth: number };

/**
 * Lays a tab out for display with the capo at `capo`: frets are recalculated
 * (same sounding notes), cells are high e first, bars are their own column.
 */
export function tabGrid(
  data: TabData,
  capo: number,
  tuning: Tuning,
  showNotes: boolean
): { columns: GridColumn[]; below: boolean; shift: number } {
  const adapted = adaptTab(data, capo);
  const columns = adapted.events.map((ev, i): GridColumn => {
    if (isBar(ev)) return { key: `b${i}`, bar: true };
    const original = data.events[i];
    const originalNotes = original && !isBar(original) ? original.notes : [];
    const cells = [5, 4, 3, 2, 1, 0].map((s): GridCell | null => {
      const n = ev.notes.find((x) => x.s === s);
      if (!n) return null;
      const writtenFret = originalNotes.find((x) => x.s === s)?.f ?? n.f;
      return {
        fret: n.f < 0 ? "×" : String(n.f),
        below: n.f < 0,
        note: soundingNote(s, writtenFret, tuning.midi, data.writtenCapo),
      };
    });
    const fretLen = Math.max(1, ...cells.map((c) => (c ? c.fret.length : 1)));
    const noteLen = showNotes ? Math.max(0, ...cells.map((c) => (c ? c.note.length : 0))) : 0;
    const minWidth = 12 + fretLen * 9 + noteLen * 6 + Math.min(Math.max(ev.gap, 0), 6) * 3;
    return { key: `n${i}`, cells, minWidth };
  });
  return { columns, below: adapted.below, shift: adapted.shift };
}

/** The line under the capo picker (mockup copy). */
export function capoMessage(capo: number, written: number, below: boolean, shift: number): { text: string; warn: boolean } {
  if (below) {
    return { text: t("tabTools.msg.below", { capo }), warn: true };
  }
  if (capo === written) return { text: t("tabTools.msg.asWritten"), warn: false };
  const sign = shift > 0 ? "+" : "";
  const where = capo === 0 ? t("tabTools.msg.whereNone") : t("tabTools.msg.whereCapo", { capo });
  return { text: t("tabTools.msg.recalculated", { shift: `${sign}${shift}`, where }), warn: false };
}
