import { getTuning, STANDARD_TUNING, tuningStringNames } from "../notes";
import { adaptTab, addTabBar, addTabNote, emptyTab, parseAsciiTab, removeLastTabEvent, soundingNote, tabToAscii, type TabData } from "../tab";
import { deepEq, done, eq, ok, test } from "./harness";

const NAMES = tuningStringNames(STANDARD_TUNING);

// The "riff do verso" from the TabNotes mockup (written with capo 2).
const riff: TabData = {
  writtenCapo: 2,
  tuningId: "standard",
  events: [
    { notes: [{ s: 1, f: 0 }], gap: 2 },
    { notes: [{ s: 2, f: 2 }], gap: 2 },
    { notes: [{ s: 3, f: 2 }], gap: 2 },
    { notes: [{ s: 4, f: 1 }], gap: 2 },
    { notes: [{ s: 3, f: 2 }], gap: 2 },
    { bar: true },
    { notes: [{ s: 1, f: 3 }], gap: 2 },
    { notes: [{ s: 2, f: 2 }], gap: 2 },
    {
      notes: [
        { s: 0, f: 1 },
        { s: 1, f: 3 },
        { s: 2, f: 3 },
        { s: 3, f: 2 },
        { s: 4, f: 1 },
        { s: 5, f: 1 },
      ],
      gap: 2,
    },
  ],
};

test("tabToAscii: 6 lines, high e first, padded columns", () => {
  const lines = tabToAscii(riff, NAMES);
  eq(lines.length, 6);
  eq(lines[0], "e|----------------|------1--");
  eq(lines[4], "A|-0--------------|3-----3--");
  eq(lines[5], "E|----------------|------1--");
  ok(new Set(lines.map((l) => l.length)).size === 1, "equal widths");
  const wide = tabToAscii({ ...riff, events: [{ notes: [{ s: 5, f: 12 }, { s: 4, f: 3 }], gap: 1 }] }, NAMES);
  eq(wide[0], "e|-12-");
  eq(wide[1], "B|-3--");
  eq(tabToAscii(riff, NAMES, { tail: 5 })[0], "e|---1--");
});

test("adaptTab capo 2→0 adds 2; 2→5 flags below", () => {
  const down = adaptTab(riff, 0);
  eq(down.shift, 2);
  eq(down.below, false);
  const first = down.events[0];
  ok(!("bar" in first) && first.notes[0].f === 2);
  const up = adaptTab(riff, 5);
  eq(up.shift, -3);
  eq(up.below, true);
  ok("bar" in up.events[5]);
});

test("soundingNote", () => {
  // A string, fret 0, capo 2 → B.
  eq(soundingNote(1, 0, STANDARD_TUNING.midi, 2), "B");
  eq(soundingNote(0, 3, STANDARD_TUNING.midi, 0), "G");
  eq(soundingNote(0, 0, getTuning("drop-d").midi, 0), "D");
  eq(soundingNote(3, 3, STANDARD_TUNING.midi, 0, true), "Bb");
});

test("tabToAscii round-trips through parseAsciiTab", () => {
  const text = tabToAscii(riff, NAMES).join("\n");
  const back = parseAsciiTab(text);
  ok(back !== null);
  deepEq(back?.events, riff.events);
  eq(back?.tuningId, "standard");
  deepEq(tabToAscii(back as TabData, NAMES), tabToAscii(riff, NAMES));

  const tricky: TabData = {
    writtenCapo: 0,
    tuningId: "drop-d",
    events: [
      { bar: true },
      { notes: [{ s: 0, f: 0 }, { s: 1, f: 12 }], gap: 1 },
      { notes: [{ s: 5, f: 10 }], gap: 3 },
      { bar: true },
      { notes: [{ s: 2, f: 7 }], gap: 0 },
      { notes: [{ s: 3, f: 9 }], gap: 1 },
      { bar: true },
    ],
  };
  const names = tuningStringNames(getTuning("drop-d"));
  const back2 = parseAsciiTab(tabToAscii(tricky, names).join("\n"));
  deepEq(back2?.events, tricky.events);
  eq(back2?.tuningId, "drop-d");
});

test("parseAsciiTab reads typical free-text tabs", () => {
  const text = [
    "Riff (capo 3)",
    "",
    "e|-------0-----|",
    "B|-----1---1---|",
    "G|---2-------2-|",
    "D|-2-----------|",
    "A|-------------|",
    "E|-------------|",
    "",
    "Letra: eu vou...",
    "e|--5h7-- x2",
    "B|-----8-",
    "G|-------",
    "D|-------",
    "A|-------",
    "E|-------",
  ].join("\n");
  const t = parseAsciiTab(text);
  ok(t !== null);
  eq(t?.writtenCapo, 3);
  const notes = (t?.events ?? []).filter((e) => !("bar" in e));
  eq(notes.length, 9);
  deepEq(notes[0], { notes: [{ s: 2, f: 2 }], gap: 1 });
  eq(parseAsciiTab("Am F C G\nsó acordes aqui"), null);
});

test("builder helpers", () => {
  let t = emptyTab();
  t = addTabNote(t, { s: 0, f: 3 }, { gap: 1 });
  t = addTabNote(t, { s: 1, f: 2 }, { stack: true });
  t = addTabBar(t);
  t = addTabNote(t, { s: 5, f: 0 });
  eq(t.events.length, 3);
  deepEq(t.events[0], { gap: 1, notes: [{ s: 0, f: 3 }, { s: 1, f: 2 }] });
  eq(removeLastTabEvent(t).events.length, 2);
});

done("tab");
