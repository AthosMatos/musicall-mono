import { nextStroke, ONE_STRUM, parseStrum, patternFor, serializeStrum, STRUM_PRESETS, strokesOf, isPattern } from "../strum";
import { renderStrokes, type Instrument, type SynthStroke } from "../synth";
import { done, eq as same, ok, test } from "./harness";

const eq = (a: unknown, b: unknown, msg?: string) => same(JSON.stringify(a), JSON.stringify(b), msg);

test("presets are valid and different", () => {
  ok(STRUM_PRESETS.every((p) => isPattern(p.pattern)), "valid");
  eq(new Set(STRUM_PRESETS.map((p) => p.pattern)).size, STRUM_PRESETS.length);
});

test("saved and read back; bad data is ignored", () => {
  eq(serializeStrum({ all: ONE_STRUM }), null);
  eq(serializeStrum({}), null);
  const map = { all: "A.DU.UDU", chorus: ONE_STRUM };
  eq(parseStrum(serializeStrum(map)), map);
  eq(parseStrum("{oops"), {});
  eq(parseStrum('{"all":"zzz","verse":".U.U.U.U"}'), { verse: ".U.U.U.U" });
});

test("a section's own pattern wins, and can be one strum", () => {
  const map = { all: "A.DU.UDU", chorus: ONE_STRUM, verse: ".U.U.U.U" };
  eq([patternFor(map, "verse"), patternFor(map, "intro"), patternFor(map, "chorus"), patternFor({}, "verse")], [".U.U.U.U", "A.DU.UDU", null, null]);
});

test("strokes under chords of half a bar, a bar and two bars", () => {
  eq(strokesOf("A.DU.UDU", 0, 4).map((s) => `${s.stroke}${s.at}`), ["A0", "D1", "U1.5", "U2.5", "D3", "U3.5"]);
  eq(strokesOf("A.DU.UDU", 4, 2).map((s) => `${s.stroke}${s.at}`), ["U0.5", "D1", "U1.5"]);
  eq(strokesOf("A.DU.UDU", 0, 8).length, 12);
});

test("tapping a beat goes round every stroke", () => {
  let c = ".";
  const seen = Array.from({ length: 5 }, () => (c = nextStroke(c)));
  eq(seen, ["D", "A", "U", "X", "."]);
});

const kinds = { D: "down", A: "accent", U: "up", X: "mute" } as const;
function song(chords: number, pattern: string, bpm = 90): SynthStroke[] {
  const beat = 60 / bpm;
  const shapes = [[45, 52, 57, 60, 64], [41, 48, 53, 57, 60, 65], [48, 52, 55, 60, 64], [43, 47, 50, 55, 59, 67]];
  return Array.from({ length: chords }, (_, i) =>
    strokesOf(pattern, 0, 4).map((s) => ({ root: 0, intervals: [], midi: shapes[i % 4], start: (i * 4 + s.at) * beat, end: (i + 1) * 4 * beat, stroke: kinds[s.stroke], chord: i })),
  ).flat();
}

test("every instrument renders: finite, normalized, exact loop length", () => {
  for (const instrument of ["acoustic", "electric", "dist", "piano", "synth"] as Instrument[]) {
    const x = renderStrokes(song(4, "A.DUX.DU"), { instrument, totalSeconds: 4 * 4 * (60 / 90) });
    eq(x.length, Math.round(4 * 4 * (60 / 90) * 22050), instrument);
    let peak = 0;
    for (const s of x) {
      if (!Number.isFinite(s)) throw new Error(`${instrument}: not finite`);
      peak = Math.max(peak, Math.abs(s));
    }
    ok(peak > 0.85 && peak <= 0.9, `${instrument} peak ${peak}`);
  }
});

const energy = (x: Float32Array, from: number, to: number) => {
  let e = 0;
  for (let i = Math.round(from * 22050); i < Math.round(to * 22050); i++) e += x[i] * x[i];
  return e / (to - from);
};

test("strokes are heard on their beats, accents louder, mutes short", () => {
  const beat = 60 / 90;
  const x = renderStrokes(song(1, "A.D.X..."), { instrument: "acoustic", totalSeconds: 4 * beat });
  ok(energy(x, 0, 0.15) > energy(x, beat, beat + 0.15), "accent louder");
  ok(energy(x, 2 * beat + 0.25, 3 * beat) < energy(x, beat + 0.25, 2 * beat) / 20, "mute stops the strings");
  const off = renderStrokes(song(1, ".U.U.U.U"), { instrument: "acoustic", totalSeconds: 4 * beat });
  ok(energy(off, 0, beat / 2 - 0.01) < 1e-6 && energy(off, beat / 2, beat) > 1e-3, "off-beat starts on the and");
});

test("a whole song is quick to prepare", () => {
  const t = Date.now();
  renderStrokes(song(70, "A.DU.UDU"), { instrument: "acoustic", sampleRate: 16000 });
  const ms = Date.now() - t;
  console.log(`  70 chords, ${Math.round(70 * 4 * (60 / 90))} s of audio: ${ms} ms`);
  ok(ms < 3000, `${ms} ms`);
});

done("strum");
