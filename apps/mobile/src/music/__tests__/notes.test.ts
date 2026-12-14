import { getTuning, midiToName, notePt, pc, spell, spellWithLetter, transposePc, TUNINGS, tuningStringNames } from "../notes";
import { deepEq, done, eq, ok, test } from "./harness";

test("pc parses names and enharmonics", () => {
  eq(pc("C"), 0);
  eq(pc("C#"), 1);
  eq(pc("Db"), 1);
  eq(pc("E#"), 5);
  eq(pc("Cb"), 11);
  eq(pc("Bb"), 10);
  eq(pc("F♯"), 6);
  eq(pc("a"), 9);
  eq(pc("H"), null);
  eq(pc("Cm"), null);
});

test("spell with and without preference", () => {
  eq(spell(10), "Bb");
  eq(spell(1), "C#");
  eq(spell(1, true), "Db");
  eq(spell(3, false), "D#");
  eq(spell(-1), "B");
  eq(spellWithLetter(3, 6), "F#");
  eq(spellWithLetter(4, 6), "Gb");
});

test("transposePc wraps", () => {
  eq(transposePc(11, 2), 1);
  eq(transposePc(0, -1), 11);
});

test("tunings", () => {
  eq(TUNINGS.length, 8);
  const std = getTuning("standard");
  deepEq(std.midi, [40, 45, 50, 55, 59, 64]);
  deepEq(std.notes, [4, 9, 2, 7, 11, 4]);
  deepEq(tuningStringNames(std), ["E", "A", "D", "G", "B", "e"]);
  deepEq(getTuning("drop-d").notes, [2, 9, 2, 7, 11, 4]);
  deepEq(getTuning("open-g").notes, [2, 7, 2, 7, 11, 2]);
  eq(getTuning("nope").id, "standard");
  ok(TUNINGS.every((t) => t.notes.length === 6 && t.midi.length === 6 && t.strings.every((s, i) => pc(s) === t.notes[i])));
});

test("names", () => {
  eq(midiToName(40), "E2");
  eq(midiToName(60), "C4");
  eq(notePt("F#"), "Fá#");
  eq(notePt("Eb"), "Mi♭");
});

done("notes");
