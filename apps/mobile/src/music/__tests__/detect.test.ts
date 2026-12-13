import { detectChord, effectiveFrets } from "../detect";
import { getTuning, STANDARD_TUNING } from "../notes";
import { deepEq, done, eq, ok, test } from "./harness";

const STD = STANDARD_TUNING.notes;

test("Am7 x02010 → Am7 with C6/A alternative", () => {
  const c = detectChord([-1, 0, 2, 0, 1, 0], null, STD, 0);
  eq(c[0].name, "Am7");
  ok(c[0].isRootPosition);
  ok(c.some((x) => x.name === "C6/A" && !x.isRootPosition));
});

test("Bm7 via barre {fret 2, from 1}", () => {
  const frets = [-1, 0, 4, 0, 3, 0];
  deepEq(effectiveFrets(frets, { fret: 2, from: 1 }), [-1, 2, 4, 2, 3, 2]);
  const c = detectChord(frets, { fret: 2, from: 1 }, STD, 0);
  eq(c[0].name, "Bm7");
  ok(c.some((x) => x.name === "D6/B"));
});

test("open shapes, slash chords, power chords", () => {
  eq(detectChord([-1, 3, 2, 0, 1, 0], null, STD)[0].name, "C");
  eq(detectChord([0, 2, 2, 1, 0, 0], null, STD)[0].name, "E");
  eq(detectChord([2, -1, 0, 2, 3, 2], null, STD)[0].name, "D/F#");
  eq(detectChord([0, 2, 2, -1, -1, -1], null, STD)[0].name, "E5");
  eq(detectChord([3, 2, 0, 0, 0, 3], null, STD)[0].name, "G");
  eq(detectChord([-1, -1, -1, -1, -1, -1], null, STD).length, 0);
});

test("capo and alternate tunings", () => {
  // Am shape with capo 2 sounds Bm.
  eq(detectChord([-1, 0, 2, 2, 1, 0], null, STD, 2)[0].name, "Bm");
  // All open in Open G sounds G.
  eq(detectChord([0, 0, 0, 0, 0, 0], null, getTuning("open-g").notes)[0].name, "G/D");
  eq(detectChord([-1, 0, 0, 0, 0, 0], null, getTuning("open-g").notes)[0].name, "G");
});

test("falls back to omitted-5th voicings", () => {
  // C7 without the 5th: x3231x
  const c = detectChord([-1, 3, 2, 3, 1, -1], null, STD);
  eq(c[0].name, "C7");
  eq(c[0].exact, false);
});

done("detect");
