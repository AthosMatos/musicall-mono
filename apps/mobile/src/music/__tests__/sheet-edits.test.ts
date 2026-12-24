import { parseSheet, serializeSheet } from "../markup";
import { appendChordLine, appendLyricLines, canMoveChordRight, insertSection, moveChordToLineEnd, removeLine, removeSection, setLineEndChord } from "../sheet-edits";
import { done, eq, ok, test } from "./harness";

const SONG = "[Verso]\n[[Am]]A cidade apaga [[C]]devagar\ne eu fico\n\n[Refrão]\n[[F]]Céu de agosto";

test("insert a section between two", () => {
  const out = serializeSheet(insertSection(parseSheet(SONG), 1, "bridge", "Ponte", ["nova linha aqui"]));
  ok(out.includes("[Ponte]\nnova linha aqui"), out);
  ok(out.indexOf("[Ponte]") < out.indexOf("[Refrão]"), "before the chorus");
  ok(out.indexOf("[Ponte]") > out.indexOf("e eu fico"), "after the verse");
});

test("insert at the very start and the very end", () => {
  const start = serializeSheet(insertSection(parseSheet(SONG), 0, "intro", "Intro"));
  ok(start.startsWith("[Intro]"), start);
  const end = serializeSheet(insertSection(parseSheet(SONG), 2, "outro", "Final", ["fim"]));
  ok(end.trimEnd().endsWith("[Final]\nfim"), end);
});

test("a headerless block after the insert point keeps its own section", () => {
  const sheet = insertSection(parseSheet("primeira linha\nsegunda linha"), 0, "intro", "Intro", ["oi"]);
  const again = parseSheet(serializeSheet(sheet));
  eq(again.sections.length, 2, "two sections after re-parse");
  eq(again.sections[0].label, "Intro");
});

test("move a chord after the last word, and it survives a re-parse", () => {
  const sheet = parseSheet(SONG);
  const moved = moveChordToLineEnd(sheet, { section: 0, line: 0, word: 3, at: 0 });
  const text = serializeSheet(moved);
  ok(text.includes("A cidade apaga devagar [[C]]") || /devagar\s*\[\[C\]\]/.test(text), text);
  const line = parseSheet(text).sections[0].lines[0];
  ok(line.kind === "lyric" && line.words[line.words.length - 1].text === "" && line.words[line.words.length - 1].chords[0].chord === "C", "chord-only word at the end");
  ok(!canMoveChordRight(parseSheet(text), { section: 0, line: 0, word: line.kind === "lyric" ? line.words.length - 1 : 0 }), "can't move further right");
});

test("put a new chord at the end of a line", () => {
  const text = serializeSheet(setLineEndChord(parseSheet(SONG), { section: 0, line: 1 }, "G"));
  ok(/e eu fico\s*\[\[G\]\]/.test(text), text);
  const twice = serializeSheet(setLineEndChord(parseSheet(text), { section: 0, line: 1 }, "D"));
  ok(/fico\s*\[\[D\]\]/.test(twice) && !twice.includes("[[G]]"), twice);
});

test("untouched sections stay byte-identical", () => {
  const out = serializeSheet(setLineEndChord(parseSheet(SONG), { section: 0, line: 1 }, "G"));
  ok(out.endsWith("[Refrão]\n[[F]]Céu de agosto"), out);
});

test("add a chord-only line to an empty intro, and it re-parses as chords", () => {
  const withIntro = insertSection(parseSheet(SONG), 0, "intro", "Intro");
  const text = serializeSheet(appendChordLine(withIntro, 0, ["Am", "F", "C", "G"]));
  ok(text.startsWith("[Intro]\n[[Am-F-C-G]]"), text);
  const line = parseSheet(text).sections[0].lines[0];
  ok(line.kind === "progression" && line.prog.flat().join(" ") === "Am F C G", JSON.stringify(line));
});

test("add lyric lines at the end of a section, before its trailing blank", () => {
  const text = serializeSheet(appendLyricLines(parseSheet(SONG), 0, ["nova linha", "", "outra"]));
  ok(/e eu fico\nnova linha\noutra\n\n\[Refrão\]/.test(text), text);
});

test("mix: chords line then lyrics in the same section", () => {
  let sheet = insertSection(parseSheet(SONG), 2, "outro", "Final");
  sheet = appendChordLine(sheet, 2, ["G", "C"]);
  sheet = appendLyricLines(sheet, 2, ["tchau"]);
  const text = serializeSheet(sheet);
  ok(text.trimEnd().endsWith("[Final]\n[[G-C]]\ntchau"), text);
});

test("remove a line", () => {
  const text = serializeSheet(removeLine(parseSheet(SONG), { section: 0, line: 1 }));
  ok(!text.includes("e eu fico") && text.includes("devagar"), text);
});

test("remove a section: the others keep their text", () => {
  eq(serializeSheet(removeSection(parseSheet(SONG), 0)).trim(), "[Refrão]\n[[F]]Céu de agosto");
  eq(serializeSheet(removeSection(parseSheet(SONG), 1)).trim(), "[Verso]\n[[Am]]A cidade apaga [[C]]devagar\ne eu fico");
  eq(removeSection(parseSheet(SONG), 9).sections.length, 2, "out of range changes nothing");
});

const GROUPED = "[Verso]\num\n\n[Refrão][[F-C]]((x2))\nprimeira\n\nsegunda\n\nterceira\n\n[Final]\nfim";

test("remove the first of grouped stanzas: the next one takes the tag", () => {
  const again = parseSheet(serializeSheet(removeSection(parseSheet(GROUPED), 1)));
  eq(again.sections.length, 4);
  eq(again.sections[1].label, "Refrão");
  eq(again.sections[1].type, "chorus");
  eq(again.sections[1].repeat, 2);
  eq(again.sections[1].prog.flat().join(" "), "F C");
  ok(again.sections[2].headerless && again.sections[2].type === "chorus", "third stanza still in the chorus");
  ok(!serializeSheet(again).includes("primeira"), "stanza removed");
});

test("remove a later grouped stanza: only that one goes", () => {
  eq(serializeSheet(removeSection(parseSheet(GROUPED), 2)), GROUPED.replace("segunda\n\n", ""));
});

test("remove pasted text with no tag, and the only section", () => {
  const again = parseSheet(serializeSheet(removeSection(parseSheet("uma\n\ndois"), 0)));
  eq(again.sections.length, 1);
  ok(again.sections[0].headerless, "still untagged");
  eq(serializeSheet(removeSection(parseSheet("[Verso]\noi"), 0)), "");
});

done("sheet-edits");
