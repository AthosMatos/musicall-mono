import {
  chordOrigin,
  circleOfFifths,
  detectKey,
  diatonicChords,
  FEELINGS,
  harmonicFunction,
  isDiatonic,
  keyName,
  keyTonicName,
  MODES,
  modeScale,
  modeTipNotes,
  parseKey,
  progressionMood,
  reharmonize,
  reharmonizeDetailed,
  romanNumeral,
  scaleSuggestions,
  substitutions,
  tension,
  type Key,
} from "../theory";
import { deepEq, done, eq, ok, test } from "./harness";

const G: Key = { tonic: 7, mode: "major" };
const C: Key = { tonic: 0, mode: "major" };
const Am: Key = { tonic: 9, mode: "minor" };

test("C–D–G → G major with IV V I", () => {
  const k = detectKey(["C", "D", "G"]);
  eq(k[0].tonic, 7);
  eq(k[0].mode, "major");
  ok(k[0].confidence > 0.5 && k[0].confidence <= 1);
  eq(k.length, 24);
  deepEq(["C", "D", "G"].map((c) => romanNumeral(c, G)), ["IV", "V", "I"]);
});

test("detectKey other progressions", () => {
  const am = detectKey(["Am", "Dm", "E7", "Am"])[0];
  deepEq([am.tonic, am.mode], [9, "minor"]);
  const c = detectKey(["Dm7", "G7", "Cmaj7", "Am7"])[0];
  deepEq([c.tonic, c.mode], [0, "major"]);
  const e = detectKey(["E", "A", "B7", "E"])[0];
  deepEq([e.tonic, e.mode], [4, "major"]);
  eq(detectKey(["???"]).length, 0);
  // One chord outside a key must outweigh the last-chord bonus.
  eq(keyName(detectKey(["G", "D", "Em", "C"])[0]), "G");
  ok(["C", "Am"].includes(keyName(detectKey(["Am", "F", "C", "G"])[0])));
  eq(keyName(detectKey(["Em", "C", "G", "D"])[0]), "Em");
  eq(keyName(detectKey(["Cm", "Ab", "Eb", "Bb"])[0]), "Cm");
  ok(detectKey(["C", "D", "G"]).every((k) => k.confidence >= 0 && k.confidence <= 1));
});

test("roman numerals", () => {
  eq(romanNumeral("Bdim", C), "vii°");
  eq(romanNumeral("Bm7b5", C), "viiø");
  eq(romanNumeral("G7", C), "V7");
  eq(romanNumeral("Fmaj7", C), "IVmaj7");
  eq(romanNumeral("Dm7", C), "ii7");
  eq(romanNumeral("Bb", C), "bVII");
  eq(romanNumeral("Ab", C), "bVI");
  eq(romanNumeral("Fm", C), "iv");
  eq(romanNumeral("F#m7b5", C), "#ivø");
  eq(romanNumeral("Gsus4", C), "Vsus4");
  eq(romanNumeral("G", Am), "bVII");
  eq(romanNumeral("F", Am), "bVI");
  eq(romanNumeral("E7", Am), "V7");
  eq(romanNumeral("Am", Am), "i");
});

test("functions, diatonic, tension", () => {
  eq(harmonicFunction("C", G), "SD");
  eq(harmonicFunction("D7", G), "D");
  eq(harmonicFunction("Em", G), "T");
  eq(harmonicFunction("F", G), "borrowed");
  eq(harmonicFunction("E7", Am), "D");
  ok(isDiatonic("G#dim7", Am));
  ok(!isDiatonic("D", Am));
  ok(isDiatonic("Cmaj7", G));
  ok(!isDiatonic("Cm", G));
  ok(tension("G", G) < tension("C", G));
  ok(tension("C", G) < tension("D7", G));
  ok(tension("Eb", G) > tension("C", G));
  ok([..."C D7 Eb Bdim".split(" ")].every((c) => tension(c, G) >= 0 && tension(c, G) <= 1));
});

test("chordOrigin", () => {
  deepEq(chordOrigin("A7", C), { kind: "secondary", target: "ii" });
  deepEq(chordOrigin("Fm", C), { kind: "borrowed", mode: "aeolian" });
  eq(chordOrigin("Bb", C).kind, "borrowed");
  deepEq(chordOrigin("D", Am), { kind: "borrowed", mode: "dorian" });
  deepEq(chordOrigin("G", C), { kind: "diatonic" });
  deepEq(chordOrigin("???", C), { kind: "chromatic" });
});

test("FEELINGS: 17 in order", () => {
  eq(FEELINGS.length, 17);
  eq(FEELINGS[0], "sadder");
  eq(FEELINGS[15], "bossa");
  eq(FEELINGS[16], "surprise");
  eq(new Set(FEELINGS).size, 17);
});

test("substitutions for D in G: ≥2 options for every feeling, deduped, never the original", () => {
  for (const f of FEELINGS) {
    const subs = substitutions("D", G, f);
    ok(subs.length >= 2 && subs.length <= 3, `${f}: ${subs.length}`);
    ok(!subs.some((s) => s.chord === "D"), `${f} returned the original`);
    eq(new Set(subs.map((s) => s.chord)).size, subs.length, `${f} dupes`);
    ok(subs.every((s) => s.id.startsWith(`${f}.`) && s.id.length > f.length + 1 && s.roman), `${f} ids`);
  }
  deepEq(substitutions("D", G, "sadder").map((s) => s.chord), ["Dm", "Bm", "Cm"]);
  deepEq(substitutions("D", G, "sadder").map((s) => s.id), ["sadder.minorVersion", "sadder.relativeMinor", "sadder.borrowedIv"]);
  deepEq(substitutions("D", G, "epic").map((s) => s.chord), ["F", "Eb", "Bb"]);
  deepEq(substitutions("D", G, "epic").map((s) => s.inKey), [false, false, false]);
  deepEq(substitutions("D", G, "surprise").map((s) => s.chord), ["Ab7", "F#", "Bb"]);
  // Wording that depends on the chord's third picks another id.
  eq(substitutions("Em", G, "tenser")[0].id, "tenser.dominant");
  eq(substitutions("D", G, "tenser")[0].id, "tenser.seventh");
  deepEq(substitutions("Am", Am, "bossa").map((s) => s.id).slice(0, 2), ["bossa.minorSixth", "bossa.minorNinth"]);
  eq(substitutions("D", G, "nope").length, 0);
});

test("substitutions in other keys and minor keys", () => {
  for (const key of [C, Am, { tonic: 3, mode: "major" } as Key, { tonic: 6, mode: "minor" } as Key]) {
    for (const chord of ["C", "Am", "E7", "F", "G"]) {
      for (const f of FEELINGS) {
        const subs = substitutions(chord, key, f);
        ok(subs.length <= 3);
        ok(subs.every((s) => !/##|bb/.test(s.chord.slice(1))), `odd spelling ${subs.map((s) => s.chord)}`);
      }
    }
  }
  deepEq(substitutions("Am", Am, "epic").map((s) => s.chord), ["G", "F", "A"]);
  ok(substitutions("Am", Am, "epic").slice(0, 2).every((s) => s.inKey));
  eq(substitutions("Eb", { tonic: 3, mode: "major" }, "sadder")[2].chord, "Abm");
  // No Cb/Fb/E#/B# chord names: bII of Eb is E, vii° of F# minor is Fdim.
  eq(substitutions("Eb", { tonic: 3, mode: "major" }, "dark")[0].chord, "E");
  eq(substitutions("F#m", { tonic: 6, mode: "minor" }, "tenser")[2].chord, "Fdim");
  eq(substitutions("F", { tonic: 6, mode: "minor" }, "sadder")[0].chord, "Fm");
});

test("reharmonize by mode", () => {
  deepEq(reharmonize(["C", "D", "G"], G, 2), ["C", "Dm", "G"]);
  deepEq(reharmonize(["C", "D", "G"], G, 3), ["C", "Dm", "Gm"]);
  deepEq(reharmonize(["C", "D", "G"], G, 1), ["C", "D", "G"]);
  deepEq(reharmonize(["C", "D", "G"], G, 0), ["C#dim", "D", "G"]);
  deepEq(reharmonize(["C", "D", "G"], G, 5), ["Cm", "Ddim", "Gm"]);
  deepEq(reharmonize(["Cmaj7", "D7", "Gmaj7"], G, 2), ["Cmaj7", "Dm7", "G7"]);
  deepEq(reharmonize(["Am", "F", "G"], Am, 3), ["Am", "F#dim", "G"]);
  deepEq(reharmonize(["Dsus4", "Eb"], G, 1), ["Dsus4", "Eb"]);
  const d = reharmonizeDetailed(["C", "D", "G"], G, 2);
  deepEq(d.map((x) => x.changed), [false, true, false]);
  eq(d[1].roman, "v");
});

test("modes, scales and tips", () => {
  eq(MODES.length, 7);
  deepEq(MODES.map((m) => m.id), ["lydian", "ionian", "mixolydian", "dorian", "aeolian", "phrygian", "locrian"]);
  deepEq(modeScale(G, 2).map((n) => n.note), ["G", "A", "B", "C", "D", "E", "F"]);
  deepEq(modeScale(G, 2).map((n) => n.changed), [false, false, false, false, false, false, true]);
  deepEq(modeScale(G, 3).map((n) => n.note), ["G", "A", "Bb", "C", "D", "E", "F"]);
  deepEq(modeTipNotes(G, 0), { raised4: "C#", II: "A", IV: "C" });
  deepEq(modeTipNotes(G, 2), { from: "F#", to: "F" });
  deepEq(modeTipNotes(G, 3), { IV: "C" });
  deepEq(modeTipNotes(G, 5), { flat2: "Ab" });
  deepEq(modeTipNotes(G, 1), {});
});

test("progressionMood", () => {
  eq(progressionMood(["C", "G", "Am", "F"], C).numerals, "I–V–vi–IV");
  eq(progressionMood(["C", "G", "Am", "F"], C).pattern, "popAxis");
  eq(progressionMood(["Am", "F", "C", "G"], C).numerals, "vi–IV–I–V");
  eq(progressionMood(["Dm7", "G7", "Cmaj7"], C).numerals, "ii–V–I");
  eq(progressionMood(["C", "D", "G"], G).numerals, "IV–V–I");
  eq(progressionMood(["G", "C", "D"], G).numerals, "I–IV–V");
  eq(progressionMood(["Am", "G", "F", "G"], Am).numerals, "i–bVII–bVI");
  eq(progressionMood(["Am", "Dm", "Em"], Am).numerals, "i–iv–v");
  eq(progressionMood(["Am", "F", "C", "G"], Am).numerals, "i–bVI–bIII–bVII");
  eq(progressionMood(["C", "Am", "F", "G"], C).numerals, "I–vi–IV–V");
  eq(progressionMood(["C", "Am", "Dm", "G7"], C).numerals, "I–vi–ii–V");
  deepEq(progressionMood(["C", "Am", "Dm", "G7"], C).tags, ["jazz", "nostalgic", "circular"]);
  const blues = progressionMood(["A7", "D7", "A7", "E7", "D7", "A7", "E7"], { tonic: 9, mode: "major" });
  deepEq([blues.pattern, blues.numerals, blues.generic], ["blues12", null, null]);
  const g = progressionMood(["C", "Bb", "Em"], C);
  deepEq([g.pattern, g.numerals], [null, null]);
  deepEq(g.generic, { start: "T", end: "T", borrowed: 1 });
  deepEq(g.tags, ["bright", "resolved", "colorful", "calm"]);
  ok(progressionMood(["G", "C", "D"], G).tags.length >= 2);
  deepEq(progressionMood([], C), { tags: [], pattern: null, numerals: null, generic: null });
});

test("scale suggestions", () => {
  deepEq(scaleSuggestions(G).slice(0, 3), [
    { root: "G", kind: "majorPentatonic" },
    { root: "E", kind: "minorPentatonic" },
    { root: "G", kind: "ionian" },
  ]);
  ok(scaleSuggestions(G, ["G", "F", "C"]).some((s) => s.root === "G" && s.kind === "mixolydian" && s.because === "F"));
  ok(scaleSuggestions(Am, ["Am", "D", "Am"]).some((s) => s.root === "A" && s.kind === "dorian" && s.because === "D"));
  deepEq(scaleSuggestions(Am)[1], { root: "C", kind: "majorPentatonic" });
  deepEq(scaleSuggestions(Am, ["Am", "E7", "A7", "D7"]).map((s) => s.kind), ["minorPentatonic", "majorPentatonic", "aeolian", "dorian", "harmonicMinor", "blues"]);
});

test("circle of fifths", () => {
  const circle = circleOfFifths(G, ["C", "D", "G"]);
  eq(circle.length, 12);
  eq(circle[0].major.name, "C");
  eq(circle[0].minor.name, "Am");
  eq(circle[1].major.name, "G");
  ok(circle[1].major.tonic && circle[1].major.inKey && circle[1].major.inProgression);
  eq(circle.filter((e) => e.major.inKey).length + circle.filter((e) => e.minor.inKey).length, 6);
  eq(circle[7].major.name, "Db");
  eq(circle[6].minor.name, "Ebm");
});

test("keys: parse, names, diatonic chords", () => {
  deepEq(parseKey("Em"), { tonic: 4, mode: "minor" });
  deepEq(parseKey("Bb"), { tonic: 10, mode: "major" });
  deepEq(parseKey("Sol maior"), { tonic: 7, mode: "major" });
  deepEq(parseKey("Lá menor"), { tonic: 9, mode: "minor" });
  deepEq(parseKey("Mi♭"), { tonic: 3, mode: "major" });
  eq(parseKey("xyz"), null);
  eq(keyName({ tonic: 8, mode: "minor" }), "G#m");
  eq(keyTonicName(G), "G");
  eq(keyTonicName({ tonic: 1, mode: "major" }), "Db");
  eq(keyTonicName({ tonic: 1, mode: "minor" }), "C#");
  deepEq(diatonicChords(G).map((d) => d.chord), ["G", "Am", "Bm", "C", "D", "Em", "F#dim"]);
  deepEq(diatonicChords(Am, true).map((d) => d.chord), ["Am7", "Bm7b5", "Cmaj7", "Dm7", "Em7", "Fmaj7", "G7"]);
});

done("theory");
