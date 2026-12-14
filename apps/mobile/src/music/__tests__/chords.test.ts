import { chordName, chordPcs, parseChord, parseChordLoose, QUALITIES, sameChord, transposeChord, triadKind } from "../chords";
import { deepEq, done, eq, ok, test } from "./harness";

test("QUALITIES covers the required set", () => {
  const need = ["", "m", "5", "dim", "aug", "sus2", "sus4", "6", "m6", "7", "m7", "maj7", "m7b5", "dim7", "7sus4", "add9", "madd9", "9", "m9", "maj9", "6/9", "11", "13", "7#9", "7b9"];
  for (const q of need) ok(Array.isArray(QUALITIES[q]), `missing ${q}`);
});

test("parseChord basics", () => {
  deepEq(parseChord("Am7"), { root: 9, quality: "m7" });
  deepEq(parseChord("C/E"), { root: 0, quality: "", bass: 4 });
  deepEq(parseChord("F#m7b5"), { root: 6, quality: "m7b5" });
  deepEq(parseChord("Bb"), { root: 10, quality: "" });
  deepEq(parseChord("Dsus4"), { root: 2, quality: "sus4" });
  deepEq(parseChord("G5"), { root: 7, quality: "5" });
  deepEq(parseChord("C6/9"), { root: 0, quality: "6/9" });
  deepEq(parseChord("C/C"), { root: 0, quality: "" });
});

test("parseChord aliases", () => {
  eq(parseChord("C°")?.quality, "dim");
  eq(parseChord("Cº")?.quality, "dim");
  eq(parseChord("Bø")?.quality, "m7b5");
  eq(parseChord("C7M")?.quality, "maj7");
  eq(parseChord("CM7")?.quality, "maj7");
  eq(parseChord("Am(add9)")?.quality, "madd9");
  eq(parseChord("Cm7(b5)")?.quality, "m7b5");
  eq(parseChord("G7(9)")?.quality, "9");
  eq(parseChord("A7(#9)")?.quality, "7#9");
  eq(parseChord("Cmaj7")?.quality, "maj7");
  eq(parseChord("Dbm")?.root, 1);
  eq(parseChord("Xm"), null);
  eq(parseChord("Cfoo"), null);
  eq(parseChord("Cconstructor"), null);
  eq(parseChordLoose("Am7(11)")?.quality, "m7");
});

test("chordName", () => {
  eq(chordName(9, "m7"), "Am7");
  eq(chordName(0, "", 4), "C/E");
  eq(chordName(10, ""), "Bb");
  eq(chordName(10, "", undefined, false), "A#");
});

test("transposeChord keeps spelling sensible", () => {
  eq(transposeChord("Bb", 3), "Db");
  eq(transposeChord("F#m", 2), "G#m");
  eq(transposeChord("C", 1), "C#");
  eq(transposeChord("A", 1), "Bb");
  eq(transposeChord("C7M", 2), "D7M");
  eq(transposeChord("D/F#", 2), "E/G#");
  eq(transposeChord("Eb/G", 2), "F/A");
  eq(transposeChord("C", 1, true), "Db");
  eq(transposeChord("C7(b13)", 2), "D7(b13)");
  eq(transposeChord("??", 2), "??");
});

test("chordPcs", () => {
  deepEq(chordPcs("Am7"), [9, 0, 4, 7]);
  deepEq(chordPcs("C/E"), [0, 4, 7]);
  deepEq(chordPcs("C/D"), [0, 4, 7, 2]);
  deepEq(chordPcs("nope"), []);
});

test("triadKind and sameChord", () => {
  eq(triadKind("m7"), "minor");
  eq(triadKind("7#9"), "major");
  eq(triadKind("m7b5"), "dim");
  eq(triadKind("sus4"), "sus");
  eq(triadKind("5"), "power");
  ok(sameChord("A#m", "Bbm"));
  ok(!sameChord("Am", "A"));
});

done("chords");
