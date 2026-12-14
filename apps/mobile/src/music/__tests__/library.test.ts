import { parseChord } from "../chords";
import { detectChord } from "../detect";
import { builtInChords, computeBaseFret, fretsToString, parseFrets, searchChords, shapeKey, shapeNotes, shapesFor } from "../library";
import { STANDARD_TUNING } from "../notes";
import { deepEq, done, eq, ok, test } from "./harness";

const lib = builtInChords();

test("library size and uniqueness", () => {
  ok(lib.length >= 180 && lib.length <= 210, `size ${lib.length}`);
  eq(new Set(lib.map(shapeKey)).size, lib.length, "duplicates");
  ok(lib.every((s) => s.builtIn && s.frets.length === 6));
  ok(lib.every((s) => parseChord(s.name) !== null), "unparseable name");
});

test("every shape sounds like its name", () => {
  for (const s of lib) {
    const cands = detectChord(s.frets, null, STANDARD_TUNING.notes, 0);
    ok(
      cands.some((c) => parseChord(c.name)?.root === parseChord(s.name)?.root && c.quality === parseChord(s.name)?.quality),
      `${s.name} ${fretsToString(s.frets)} detected as ${cands.map((c) => c.name).join(",")}`,
    );
  }
});

test("F has a barre on fret 1 from the low E; Bm barre on 2 from A", () => {
  const f = lib.find((s) => s.name === "F");
  deepEq(f?.frets, [1, 3, 3, 2, 1, 1]);
  deepEq(f?.barre, { fret: 1, from: 0, to: 5 });
  eq(f?.baseFret, 1);
  const bm = lib.find((s) => s.name === "Bm");
  deepEq(bm?.frets, [-1, 2, 4, 4, 3, 2]);
  deepEq(bm?.barre, { fret: 2, from: 1, to: 5 });
});

test("open shapes present, power chords without barre, baseFret rule", () => {
  for (const n of ["C", "Cmaj7", "C7", "Cadd9", "D", "Dm", "D7", "Dmaj7", "Dsus2", "Dsus4", "E", "Em", "E7", "Em7", "G", "G7", "Gmaj7", "G6", "A", "Am", "A7", "Am7", "Amaj7", "Asus2", "Asus4", "B7"])
    ok(lib.some((s) => s.name === n && !s.barre), `missing open ${n}`);
  ok(lib.filter((s) => s.name.endsWith("5")).every((s) => !s.barre));
  const cBarre = lib.find((s) => s.name === "C" && s.barre);
  eq(cBarre?.baseFret, 3);
  eq(computeBaseFret([-1, 0, 2, 2, 1, 0]), 1);
  eq(computeBaseFret([-1, 7, 9, 9, 9, 7], { fret: 7 }), 7);
  ok(["Bb", "Eb", "Ab", "F#", "C#"].every((n) => lib.some((s) => s.name === n)));
  ok(!lib.some((s) => /^(A#|D#|G#|Db|Gb)/.test(s.name)));
});

test("searchChords", () => {
  const a = searchChords("a", lib);
  eq(a[0].name, "A");
  ok(a.every((s) => s.name.toLowerCase().startsWith("a")));
  const firstNonMajor = a.findIndex((s) => parseChord(s.name)?.quality !== "");
  ok(a.slice(0, firstNonMajor).every((s) => s.name === "A"), "majors first");
  const am = searchChords("Am", lib);
  eq(am[0].name, "Am");
  eq(searchChords("A#m", lib)[0].name, "Bbm");
  eq(searchChords("B", lib)[0].name, "B");
  eq(searchChords("", lib).length, lib.length);
  eq(shapesFor("A#", lib)[0].name, "Bb");
});

test("frets helpers and shapeNotes", () => {
  deepEq(parseFrets("x32010"), [-1, 3, 2, 0, 1, 0]);
  deepEq(parseFrets("8 10 10 9 8 8"), [8, 10, 10, 9, 8, 8]);
  eq(parseFrets("x3201"), null);
  eq(fretsToString([8, 10, 10, 9, 8, 8]), "8 10 10 9 8 8");
  deepEq(shapeNotes({ frets: [-1, 3, 2, 0, 1, 0] }, STANDARD_TUNING.midi), [null, 0, 4, 7, 0, 4]);
  deepEq(shapeNotes({ frets: [-1, 3, 2, 0, 1, 0] }, STANDARD_TUNING.midi, 2), [null, 2, 6, 9, 2, 6]);
});

done("library");
