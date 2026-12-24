import { chordsInOrder, parseSheet, plainText, serializeSheet } from "../markup";
import { carryChordsText, lyricsOnly, sameLyrics } from "../part-sheets";
import { insertSection, removeSection } from "../sheet-edits";
import { done, eq as same, ok, test } from "./harness";

const eq = (a: unknown, b: unknown, msg?: string) => same(JSON.stringify(a), JSON.stringify(b), msg);

const BASE = "[Intro]\n[[Am-F-C-G]]\n\n[Verso]\n[[Am]]A cidade apaga [[F]]devagar\ne eu [[C]]fico aqui [[G]]\n\n[Refrão]((x2))\n[[F]]Céu de ((suave))agosto\n\nsegunda [[C]]estrofe";
const SOLO = "[Intro]\n[[Em-D]]\n\n[Verso]\n[[Em]]A cidade [[C]]apaga devagar\ne [[G]]eu fico aqui [[D]]\n\n[Refrão]((x2))\nCéu [[C]]de ((suave))agosto\n\n[[G]]segunda estrofe";

const chords = (text: string) => parseSheet(text).sections.map((s) => chordsInOrder(s).join(" "));
/** Survives a save and re-read. */
const again = (text: string) => serializeSheet(parseSheet(text));

test("same words: nothing moves, in both directions", () => {
  eq(carryChordsText(BASE, SOLO), SOLO);
  eq(carryChordsText(SOLO, BASE), BASE);
  ok(sameLyrics(BASE, SOLO), "same lyrics");
});

test("chord edits don't count as lyric edits", () => {
  ok(sameLyrics(BASE, BASE.replace("[[C]]fico", "fico").replace("[[Am-F-C-G]]", "[[Am]]")), "chords only");
  ok(!sameLyrics(BASE, BASE.replace("fico", "vou")), "a word");
  ok(!sameLyrics(BASE, BASE.replace("[Verso]", "[Ponte]")), "a section");
  ok(!sameLyrics(BASE, BASE.replace("suave", "forte")), "a note");
});

test("a changed word keeps the other part's chords", () => {
  const out = carryChordsText(BASE.replace("cidade", "rua"), SOLO);
  eq(out, SOLO.replace("cidade", "rua"));
});

test("a new line and a new section arrive without chords", () => {
  const line = carryChordsText(BASE.replace("[[G]]\n\n[Ref", "[[G]]\nlinha [[Am]]nova\n\n[Ref"), SOLO);
  ok(line.includes("aqui [[D]]\nlinha nova\n"), line);
  eq(chords(line), chords(SOLO));
  const sec = carryChordsText(serializeSheet(insertSection(parseSheet(BASE), 2, "bridge", "Ponte", ["uma ponte"])), SOLO);
  eq(chords(sec), ["Em D", "Em C G D", "", "C", "G"]);
  eq(parseSheet(sec).sections[2].label, "Ponte");
});

test("a repeated section added at the end leaves the first one's chords alone", () => {
  const out = carryChordsText(`${BASE}\n\n[Verso 2]\n[[Am]]A cidade apaga [[F]]devagar\ne eu [[C]]fico aqui`, SOLO);
  eq(chords(out), [...chords(SOLO), ""]);
});

test("a deleted section takes only its own chords", () => {
  eq(chords(carryChordsText(serializeSheet(removeSection(parseSheet(BASE), 0)), SOLO)), ["Em C G D", "C", "G"]);
  eq(chords(carryChordsText(serializeSheet(removeSection(parseSheet(BASE), 1)), SOLO)), ["Em D", "C", "G"]);
  eq(chords(carryChordsText(serializeSheet(removeSection(parseSheet(BASE), 2)), SOLO)), ["Em D", "Em C G D", "G"]);
});

test("renaming a section, its notes and repeats are shared", () => {
  const out = carryChordsText(BASE.replace("[Refrão]((x2))", "[Ponte]((leve))"), SOLO);
  eq(out, SOLO.replace("[Refrão]((x2))", "[Ponte]((leve))"));
  eq(carryChordsText(BASE.replace("((suave))", ""), SOLO), SOLO.replace("((suave))", ""));
});

test("header progressions stay with their part", () => {
  const a = "[Verso][[Am-F]]\num dois\n\n[Refrão][[C-G]]\ntrês";
  const b = "[Verso][[Em-D]]\num dois\n\n[Refrão]\ntrês";
  eq(carryChordsText(a, b), b);
  eq(carryChordsText(b, a), a);
  eq(carryChordsText(a.replace("três", "quatro"), b), b.replace("três", "quatro"));
});

test("chord-only lines between and after lyrics keep their place", () => {
  const own = "[Verso]\num\n[[Em-D]]\ndois\n[[G]]";
  eq(carryChordsText("[Verso]\n[[Am]]um\ndois", own), own);
  eq(carryChordsText("[Verso]\n[[Am]]um\ndois\ntrês", own), "[Verso]\num\n[[Em-D]]\ndois\ntrês\n[[G]]");
});

test("an untagged block of chords in one part doesn't become a section in the others", () => {
  const base = "[Solo]\n[[Am-F]]\n\n[[C-G]]\n\n[Verso]\nfim";
  ok(sameLyrics(base, "[Solo]\n\n[Verso]\nfim"), "same structure");
  eq(chords(again(carryChordsText(base, "[Solo]\n[[Em]]\n\n[Verso]\n[[D]]fim"))), ["Em", "D"]);
  eq(chords(again(carryChordsText("[Solo]\n[[Em]]\n\n[Verso]\n[[D]]outro fim", base))).filter(Boolean), ["Am F", "C G"]);
});

test("start empty: the same lyrics with no chords", () => {
  const out = lyricsOnly(BASE);
  eq(chords(out).join(""), "");
  eq(plainText(parseSheet(out)), plainText(parseSheet(BASE)));
  eq(parseSheet(out).sections.filter((s) => !s.headerless).map((s) => s.label), ["Intro", "Verso", "Refrão"]);
  ok(sameLyrics(out, BASE), "in step with Base");
  eq(carryChordsText(out, BASE), BASE);
});

test("all lyrics removed, then written again", () => {
  const none = carryChordsText("", SOLO);
  eq(none, "");
  eq(plainText(parseSheet(carryChordsText(BASE, none))), plainText(parseSheet(BASE)));
});

test("many random edits: words always match and nothing invents chords", () => {
  let seed = 7;
  const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  const words = ["lua", "mar", "sol", "vento", "rua"];
  let base = BASE;
  let solo = SOLO;
  for (let i = 0; i < 400; i++) {
    const src = i % 3 === 0 ? solo : base;
    const lines = src.split("\n");
    const k = rnd(lines.length);
    const op = rnd(5);
    if (op === 0) lines.splice(k, 0, `${words[rnd(5)]} ${words[rnd(5)]}`);
    else if (op === 1 && lines.length > 8) lines.splice(k, 1);
    else if (op === 2) lines[k] = `${lines[k]} ${words[rnd(5)]}`.trim();
    else if (op === 3) lines.splice(k, 0, "", `[Ponte ${rnd(9)}]`, words[rnd(5)]);
    else if (op === 4) lines.splice(k, 0, "");
    const next = again(lines.join("\n"));
    const other = src === solo ? base : solo;
    const carried = again(carryChordsText(next, other));
    eq(plainText(parseSheet(carried)), plainText(parseSheet(next)), `words, step ${i}`);
    const had = chords(other).join(" ").split(" ").filter(Boolean).length;
    ok(chords(carried).join(" ").split(" ").filter(Boolean).length <= had, `no new chords, step ${i}`);
    eq(again(carryChordsText(next, carried)), carried, `stable, step ${i}`);
    if (src === solo) [solo, base] = [next, carried];
    else [base, solo] = [next, carried];
  }
});

done("part-sheets");
