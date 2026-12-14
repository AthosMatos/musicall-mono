/**
 * Plain node test (no jest): compile with tsc to CommonJS and run the output with node.
 */
import { mergePlainLyrics } from "../lyrics-merge";
import { parseSheet, plainText, serializeSheet } from "../markup";
import { eq, done, ok, test } from "./harness";

/** Merge `text` into the markup `src` and serialize the result. */
function merge(src: string, text: string): string {
  return serializeSheet(mergePlainLyrics(parseSheet(src), text));
}

/** Merge, then check the result re-parses to the lyrics we typed. */
function mergeRoundTrip(src: string, text: string): string {
  const out = merge(src, text);
  eq(plainText(parseSheet(out)), text, "lyrics after re-parse:");
  return out;
}

const SONG = [
  "[Intro][[A5 D5 E5 (x3) ; A5 D5 E5 A5]]",
  "",
  "[Verso 1]((dedilhado))",
  "[[Am]]Quando eu te [[F]]vejo  passar",
  "[[C]]Coração ((forte)) dispara [[G]]",
  "[[Em]] [[C]] [[G]]",
  "word[[D]] de [[E7]]novo",
  "",
  "[[Am]]Bloco sem cabeçalho",
  "",
  "[Refrão][[C-G-Am-F]]((x2))",
  "[[C]]Canta comi[[G]]go",
  "[[Am]]Canta [[F]]bem alto",
  "",
  "[Solo][[A5 D5]]",
  "",
  "[Final]",
  "Fim da can[[C]]ção",
].join("\n");

test("identity: plainText merges back to the exact markup", () => {
  const sheet = parseSheet(SONG);
  eq(serializeSheet(sheet), SONG, "fixture round-trips:");
  const merged = mergePlainLyrics(sheet, plainText(sheet));
  ok(merged === sheet, "same sheet object back");
  eq(serializeSheet(merged), SONG);
});

test("identity: whitespace-only differences change nothing", () => {
  const sheet = parseSheet(SONG);
  const loose = "\n\n" + plainText(sheet).replace(/ /g, "  ").replace(/\n/g, "  \n") + "\n\n";
  eq(serializeSheet(mergePlainLyrics(sheet, loose)), SONG);
  const doubled = plainText(sheet).replace(/\n\n/g, "\n\n\n");
  eq(serializeSheet(mergePlainLyrics(sheet, doubled)), SONG);
});

test("identity: empty sheet and empty text", () => {
  const sheet = parseSheet("");
  ok(mergePlainLyrics(sheet, "") === sheet);
  ok(mergePlainLyrics(sheet, "\n  \n") === sheet);
});

test("edit a word under a chord keeps the chord", () => {
  eq(mergeRoundTrip("[[C]]Canta comi[[G]]go", "Dança comigo"), "[[C]]Dança comi[[G]]go");
  // the chord keeps its letter, clamped to the new word
  eq(mergeRoundTrip("[[C]]Canta comi[[G]]go", "Canta com"), "[[C]]Canta co[[G]]m");
  // case and punctuation edits keep chords and notes exactly
  eq(mergeRoundTrip("[[C]]canta ((suave))comi[[G]]go", "Canta, comigo!"), "[[C]]Canta, ((suave))comi[[G]]go!");
});

test("delete a word with a chord: the chord moves right", () => {
  eq(mergeRoundTrip("[[C]]Canta [[F]]bem comi[[G]]go", "Canta comigo"), "[[C]]Canta [[F]]comi[[G]]go");
  // two words gone: both chords land on the next word, in order
  eq(mergeRoundTrip("[[C]]a [[D]]b [[E]]c d", "a d"), "[[C]]a [[D]][[E]]d");
});

test("delete the last word with a chord: it becomes an end chord", () => {
  eq(mergeRoundTrip("[[C]]Canta comi[[G]]go", "Canta"), "[[C]]Canta [[G]]");
  eq(mergeRoundTrip("[[C]]Canta comi[[G]]go [[D]]", "Canta"), "[[C]]Canta [[G]] [[D]]");
});

test("chord-only words keep their place", () => {
  // an end-of-line chord stays at the end
  eq(mergeRoundTrip("Canta comigo [[G]]", "Canta comigo agora"), "Canta comigo agora [[G]]");
  // a mid-line chord stays before the word it preceded
  eq(mergeRoundTrip("Canta [[G]] comigo", "Canta muito comigo"), "Canta muito [[G]] comigo");
  eq(mergeRoundTrip("Canta [[G]] comigo", "Canta"), "Canta [[G]]");
  // removed word between a standalone chord and the next word: order kept
  eq(mergeRoundTrip("a [[G]] [[C]]b c", "a c"), "a [[G]] [[C]]c");
});

test("replaced words take the chords of the words they replace", () => {
  eq(mergeRoundTrip("[[C]]um dois [[G]]três", "um 2 três"), "[[C]]um 2 [[G]]três");
  eq(mergeRoundTrip("[[C]]um [[D]]dois [[G]]três", "uno dos tres"), "[[C]]uno [[D]]dos [[G]]tres");
  // fewer new words: chords spread over them
  eq(mergeRoundTrip("x [[C]]um [[D]]dois [[E]]três y", "x A B y"), "x [[C]][[D]]A [[E]]B y");
  // notes of removed words are dropped
  eq(mergeRoundTrip("x ((nota))um y", "x dois y"), "x dois y");
});

test("add a line: no chords, after the previous line", () => {
  const src = "[Verso]\n[[C]]A b\n[[G]]C d";
  eq(mergeRoundTrip(src, "A b\nNova linha\nC d"), "[Verso]\n[[C]]A b\nNova linha\n[[G]]C d");
  eq(mergeRoundTrip(src, "A b\nC d\nNo fim"), "[Verso]\n[[C]]A b\n[[G]]C d\nNo fim");
  eq(mergeRoundTrip(src, "No começo\nA b\nC d"), "[Verso]\nNo começo\n[[C]]A b\n[[G]]C d");
  // after the previous line, before a progression line that follows it
  eq(mergeRoundTrip("[[C]]A b\n[[Am]] [[F]]\n[[G]]C d", "A b\nX\nC d"), "[[C]]A b\nX\n[[Am]] [[F]]\n[[G]]C d");
});

test("add a line at the start of a later block", () => {
  const src = "[Verso]\n[[C]]A b\n\n[Refrão]\n[[F]]C d";
  eq(mergeRoundTrip(src, "A b\n\nX\nC d"), "[Verso]\n[[C]]A b\n\n[Refrão]\nX\n[[F]]C d");
  eq(mergeRoundTrip(src, "A b\nX\n\nC d"), "[Verso]\n[[C]]A b\nX\n\n[Refrão]\n[[F]]C d");
});

test("delete a line", () => {
  const src = "[Verso]\n[[C]]A b\n[[D]]B c\n[[G]]C d";
  eq(mergeRoundTrip(src, "A b\nC d"), "[Verso]\n[[C]]A b\n[[G]]C d");
  eq(mergeRoundTrip(src, "B c\nC d"), "[Verso]\n[[D]]B c\n[[G]]C d");
  // delete one line and edit the next: the edit keeps the right line's chords
  eq(mergeRoundTrip(src, "A b\nC dd"), "[Verso]\n[[C]]A b\n[[G]]C dd");
  // the progression line and header stay when all lyrics go
  eq(merge("[Verso][[Am]]\n[[C]]A b\n[[Em]] [[G]]", ""), "[Verso][[Am]]\n[[Em]] [[G]]");
});

test("delete a whole headerless block", () => {
  const src = "[Verso]\nA b\n\nC d\n\nE f";
  eq(mergeRoundTrip(src, "A b\n\nE f"), "[Verso]\nA b\n\nE f");
  eq(mergeRoundTrip(src, "A b\n\nC d"), "[Verso]\nA b\n\nC d");
  eq(mergeRoundTrip("A b\n\nC d", "C d"), "C d");
});

test("add a blank line splits the block, never a section", () => {
  const src = "[Verso]\n[[C]]A b\n[[G]]C d";
  const sheet = mergePlainLyrics(parseSheet(src), "A b\n\nC d");
  eq(sheet.sections.length, 1, "sections in the merged model:");
  eq(serializeSheet(sheet), "[Verso]\n[[C]]A b\n\n[[G]]C d");
  eq(plainText(parseSheet(serializeSheet(sheet))), "A b\n\nC d");
  // removing a break between blocks cannot merge sections: nothing changes
  const two = "[Verso]\nA b\n\n[Refrão]\nC d";
  eq(merge(two, "A b\nC d"), two);
});

test("new blocks between and after existing blocks", () => {
  const src = "[Verso]\nA b\n\n[Refrão]\nC d";
  eq(mergeRoundTrip(src, "A b\n\nNovo\n\nC d"), "[Verso]\nA b\n\nNovo\n\n[Refrão]\nC d");
  eq(mergeRoundTrip(src, "A b\n\nC d\n\nOutro bloco\nfim"), "[Verso]\nA b\n\n[Refrão]\nC d\n\nOutro bloco\nfim");
  eq(mergeRoundTrip("A b\n\nC d", "A b\n\nNovo\n\nC d"), "A b\n\nNovo\n\nC d");
});

test("lyrics into a sheet with no lyrics", () => {
  eq(mergeRoundTrip("", "Primeira linha\n\nSegunda"), "Primeira linha\n\nSegunda");
  eq(merge("[Intro][[A D]]", "Letra nova"), "[Intro][[A D]]\nLetra nova");
});

test("edit across two sections keeps headers and chords", () => {
  const src = "[Verso][[Am-F]]\n[[Am]]Quando eu [[F]]canto\n\n[Refrão]((x2))\n[[C]]Todo mundo [[G]]canta";
  eq(
    mergeRoundTrip(src, "Quando nós cantamos\n\nTodo mundo dança"),
    "[Verso][[Am-F]]\n[[Am]]Quando nós [[F]]cantamos\n\n[Refrão]((x2))\n[[C]]Todo mundo [[G]]dança",
  );
});

test("unchanged lines stay byte-identical next to an edit", () => {
  const src = "[Verso]\nword[[D]] de  [[E7]]novo\n[[C]]Canta comi[[G]]go\nfim  ((devagar))";
  eq(mergeRoundTrip(src, "word de novo\nDança comigo\nfim"), "[Verso]\nword[[D]] de  [[E7]]novo\n[[C]]Dança comi[[G]]go\nfim  ((devagar))");
  // the full song: edit one line, everything else as written
  const sheet = parseSheet(SONG);
  const out = serializeSheet(mergePlainLyrics(sheet, plainText(sheet).replace("Bloco sem cabeçalho", "Bloco novo")));
  eq(out, SONG.replace("[[Am]]Bloco sem cabeçalho", "[[Am]]Bloco novo"));
});

test("Portuguese accents", () => {
  eq(mergeRoundTrip("[[Am]]Coração [[F]]não", "Corações não"), "[[Am]]Corações [[F]]não");
  // decomposed input (NFD) is the same text: nothing changes
  const src = "[[Am]]Coração [[F]]não pára";
  eq(merge(src, "Coração não pára"), src);
  eq(mergeRoundTrip("[[C]]Ação e [[G]]emoção", "Ação, emoção"), "[[C]]Ação, [[G]]emoção");
  eq(mergeRoundTrip("[[D]]Você é [[A]]minha", "Você é minha canção"), "[[D]]Você é [[A]]minha canção");
});

test("repeated lines align with the right copy", () => {
  const src = "[[C]]la la\n[[G]]lê lê\n\n[[C]]la la\n[[G]]lê lê";
  eq(mergeRoundTrip(src, "la la\nlê lê\n\nla la\nlê lê lê"), "[[C]]la la\n[[G]]lê lê\n\n[[C]]la la\n[[G]]lê lê lê");
});

test("the input sheet is not mutated", () => {
  const sheet = parseSheet(SONG);
  const before = JSON.stringify(sheet);
  mergePlainLyrics(sheet, "tudo novo\n\noutra coisa");
  mergePlainLyrics(sheet, plainText(sheet).replace("Canta", "Dança"));
  eq(JSON.stringify(sheet), before);
});

done("lyrics-merge");
