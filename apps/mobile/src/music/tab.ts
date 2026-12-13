// Guitar tablature: data model, ASCII rendering/parsing, capo adaptation and sounding notes.

import { getTuning, mod12, pc, spell, TUNINGS, tuningStringNames } from "./notes";

export type TabNote = {
  /** String index, 0 = low E … 5 = high e. */
  s: number;
  f: number;
};
export type TabEvent = { notes: TabNote[]; gap: number } | { bar: true };
export type TabData = { events: TabEvent[]; writtenCapo: number; tuningId: string };
export type TabNoteEvent = Extract<TabEvent, { notes: TabNote[] }>;

export function isBar(ev: TabEvent): ev is { bar: true } {
  return "bar" in ev;
}

export function emptyTab(tuningId = "standard", writtenCapo = 0): TabData {
  return { events: [], writtenCapo, tuningId };
}

const fretText = (f: number): string => (f < 0 ? "x" : String(f));

export interface AsciiOptions {
  /** Prefix each line with the string name (default true). */
  names?: boolean;
  /** Keep only the last N characters of each body (live preview). */
  tail?: number;
}

/**
 * Renders 6 lines, high e first: "e|-0--2--|3--". Each column is as wide as its widest fret,
 * followed by `gap` dashes; bars render as "|". Frets below the capo (negative) render as "x".
 * `tuningNames` are low → high; defaults to the tab's tuning.
 */
export function tabToAscii(data: TabData, tuningNames?: string[], opts: AsciiOptions = {}): string[] {
  const names = tuningNames ?? tuningStringNames(getTuning(data.tuningId));
  const bodies = ["", "", "", "", "", ""];
  for (const ev of data.events) {
    if (isBar(ev)) {
      for (let s = 0; s < 6; s++) bodies[s] += "|";
      continue;
    }
    const w = Math.max(1, ...ev.notes.map((n) => fretText(n.f).length));
    const gap = "-".repeat(Math.max(0, ev.gap));
    for (let s = 0; s < 6; s++) {
      const note = ev.notes.find((n) => n.s === s);
      const v = note ? fretText(note.f) : "";
      bodies[s] += v + "-".repeat(w - v.length) + gap;
    }
  }
  const showNames = opts.names !== false;
  const nameW = Math.max(...names.map((n) => n.length));
  return [5, 4, 3, 2, 1, 0].map((s) => {
    const body = opts.tail && bodies[s].length > opts.tail ? bodies[s].slice(bodies[s].length - opts.tail) : bodies[s];
    return (showNames ? (names[s] ?? "").padEnd(nameW) : "") + "|-" + body;
  });
}

/**
 * Re-fingers a tab for another capo with the same sounding notes:
 * new fret = fret − (toCapo − writtenCapo). `below` is true when some note would fall under the capo (negative fret).
 */
export function adaptTab(data: TabData, toCapo: number): { events: TabEvent[]; below: boolean; shift: number } {
  const shift = data.writtenCapo - toCapo;
  let below = false;
  const events = data.events.map((ev): TabEvent => {
    if (isBar(ev)) return { bar: true };
    return {
      gap: ev.gap,
      notes: ev.notes.map((n) => {
        const f = n.f + shift;
        if (f < 0) below = true;
        return { s: n.s, f };
      }),
    };
  });
  return { events, below, shift };
}

/** MIDI number that sounds for string `s`, fret `f` with a capo. */
export function soundingMidi(s: number, f: number, tuningMidi: number[], capo = 0): number {
  return tuningMidi[s] + capo + f;
}

/** Spelled note that sounds for string `s`, fret `f` with a capo ("F#"). */
export function soundingNote(s: number, f: number, tuningMidi: number[], capo = 0, preferFlats?: boolean): string {
  return spell(mod12(soundingMidi(s, f, tuningMidi, capo)), preferFlats);
}

// ─── Builder helpers (immutable) ─────────────────────────────────────────────

/** Adds a note: stacked onto the last column (chord) when `stack`, otherwise as a new column with `gap` dashes. */
export function addTabNote(data: TabData, note: TabNote, opts: { stack?: boolean; gap?: number } = {}): TabData {
  const events = data.events.slice();
  const last = events[events.length - 1];
  if (opts.stack && last && !isBar(last)) {
    events[events.length - 1] = { gap: last.gap, notes: last.notes.filter((n) => n.s !== note.s).concat([note]) };
  } else {
    events.push({ notes: [note], gap: opts.gap ?? 2 });
  }
  return { ...data, events };
}

export function addTabBar(data: TabData): TabData {
  return { ...data, events: data.events.concat([{ bar: true }]) };
}

export function removeLastTabEvent(data: TabData): TabData {
  return { ...data, events: data.events.slice(0, -1) };
}

// ─── ASCII parsing ───────────────────────────────────────────────────────────

const TAB_BODY = /^[-0-9|xXhpbrsSvV\/\\~().^*=<>]+$/;

/** Splits "e|--3--|" into name + body; null when the line does not look like a tab string. */
function splitTabLine(line: string): { name?: string; body: string } | null {
  const clean = line.replace(/[–—]/g, "-").replace(/\s+$/, "");
  const m = /^\s*([A-Ga-g](?:#|b|♯|♭)?)?\s*(\|{1,2}|:)?(.*)$/.exec(clean);
  if (!m) return null;
  const name = m[1];
  const sep = m[2];
  const body = (m[3] ?? "").split(/\s/)[0];
  if (!body || !TAB_BODY.test(body)) return null;
  const dashes = (body.match(/-/g) ?? []).length;
  if (dashes < (name || sep ? 2 : 4)) return null;
  if (name && !sep && body[0] !== "-") return null;
  return { name, body };
}

const isDigit = (ch: string | undefined): boolean => ch !== undefined && ch >= "0" && ch <= "9";

/** Reads a fret number starting at `c` (one or two digits, ≤ 24, no leading zero). */
function readFret(row: string, c: number): { f: number; len: number } {
  const two = row.slice(c, c + 2);
  if (two.length === 2 && isDigit(two[1]) && two[0] !== "0" && Number(two) <= 24) return { f: Number(two), len: 2 };
  return { f: Number(row[c]), len: 1 };
}

function parseBlock(rows: string[]): TabEvent[] {
  const len = Math.max(...rows.map((r) => r.length));
  const startsAt = (r: number, c: number): boolean => isDigit(rows[r][c]) && !isDigit(rows[r][c - 1]);
  type Tok = { c: number; bar: true } | { c: number; w: number; notes: TabNote[] };
  const toks: Tok[] = [];
  let c = 0;
  while (c < len) {
    if (rows.every((row) => row[c] === "|")) {
      toks.push({ c, bar: true });
      c++;
      continue;
    }
    const starts = rows.map((_, r) => r).filter((r) => startsAt(r, c));
    if (!starts.length) {
      c++;
      continue;
    }
    const notes: TabNote[] = [];
    const used = new Set<number>();
    let w = 1;
    for (const r of starts) {
      const { f, len: l } = readFret(rows[r], c);
      notes.push({ s: 5 - r, f });
      used.add(r);
      w = Math.max(w, l);
    }
    // Right-aligned numbers next to a two-digit fret belong to the same column.
    for (let k = 1; k < w; k++) {
      for (let r = 0; r < rows.length; r++) {
        if (used.has(r) || !startsAt(r, c + k)) continue;
        const { f, len: l } = readFret(rows[r], c + k);
        notes.push({ s: 5 - r, f });
        used.add(r);
        w = Math.max(w, k + l);
      }
    }
    notes.sort((a, b) => a.s - b.s);
    toks.push({ c, w, notes });
    c += w;
  }
  return toks.map((t, i): TabEvent => {
    if ("bar" in t) return { bar: true };
    const next = toks[i + 1];
    const end = next ? next.c : len;
    return { notes: t.notes, gap: Math.max(0, end - (t.c + t.w)) };
  });
}

function detectTuningId(names: Array<string | undefined>): string {
  // names arrive high → low (as written); tunings are stored low → high.
  const pcs = names.slice().reverse().map((n) => (n ? pc(n) : null));
  if (pcs.some((p) => p === null)) return "standard";
  return TUNINGS.find((t) => t.notes.every((p, i) => p === pcs[i]))?.id ?? "standard";
}

/**
 * Best-effort parser for plain ASCII tabs (6-line systems, high e on top), so old free-text tabs can open
 * in the builder. Technique marks (h, p, /, ~…) are treated as spacing. Reads "capo N" from the text.
 * Returns null when no 6-string system with notes is found.
 */
export function parseAsciiTab(text: string): TabData | null {
  const lines = text.split(/\r?\n/);
  const split = lines.map(splitTabLine);
  const events: TabEvent[] = [];
  let tuningId: string | null = null;
  let i = 0;
  while (i < split.length) {
    if (!split[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < split.length && split[j]) j++;
    const run = split.slice(i, j) as Array<{ name?: string; body: string }>;
    if (run.length % 6 === 0) {
      for (let k = 0; k < run.length; k += 6) {
        const block = run.slice(k, k + 6);
        if (tuningId === null) tuningId = detectTuningId(block.map((b) => b.name));
        const evs = parseBlock(block.map((b) => b.body));
        const prev = events[events.length - 1];
        if (prev && !isBar(prev) && evs.length && !isBar(evs[0])) events.push({ bar: true });
        events.push(...evs);
      }
    }
    i = j;
  }
  if (!events.some((e) => !isBar(e))) return null;
  const capo = /capo(?:traste)?\s*(?:na\s+|no\s+|em\s+)?(?:casa\s+)?(\d{1,2})/i.exec(text);
  return { events, writtenCapo: capo ? Number(capo[1]) : 0, tuningId: tuningId ?? "standard" };
}
