import Realm from "realm";
import * as fs from "fs";
import * as V1 from "./v1/schemas";
import * as V2 from "./v2/schemas";
import * as V3 from "./v3/schemas";
import * as Current from "../../src/db/schemas";
import { backupFileName, migrate, SCHEMA_VERSION } from "../../src/db/migrations";
import { createPart, getSongChordShapes, restoreSheets, saveSheet, setSongChordShape, setSongStrum, startPartSheet } from "../../src/db/repository";

const root = process.argv[2];
for (const f of fs.readdirSync(root)) if (f.startsWith("test.realm") || f.startsWith("case-")) fs.rmSync(root + "/" + f, { recursive: true, force: true });
let fails = 0;
let checks = 0;
const eq = (name: string, a: unknown, b: unknown) => { checks++; const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : ` → got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`)); };
const section = (title: string) => console.log(`\n── ${title}`);

const d = (n: number) => new Date(2026, 0, n);
const DB = "musicall.realm";

type Dump = Record<string, Record<string, Record<string, unknown>>>;

/** Every object of every type, as plain JSON keyed by primary key. */
function dump(realm: Realm): Dump {
  const out: Dump = {};
  for (const schema of realm.schema) {
    const rows: Record<string, Record<string, unknown>> = {};
    for (const obj of realm.objects(schema.name)) {
      const json = JSON.parse(JSON.stringify((obj as any).toJSON()));
      rows[json.id] = json;
    }
    out[schema.name] = rows;
  }
  return out;
}

/**
 * Checks that every object and every field of `before` is still there with the
 * same value (fields listed in `changed` are migrated on purpose and checked
 * on their own).
 */
function sameData(realm: Realm, before: Dump, changed: Record<string, string[]> = {}) {
  const after = dump(realm);
  for (const [type, rows] of Object.entries(before)) {
    const skip = new Set(changed[type] ?? []);
    const ids = Object.keys(rows).sort();
    eq(`${type}: every object kept (${ids.length})`, Object.keys(after[type] ?? {}).sort(), ids);
    const fields = Object.keys(Object.values(rows)[0] ?? {}).filter((k) => !skip.has(k));
    const pick = (row: Record<string, unknown> | undefined) => fields.map((k) => [k, row?.[k]]);
    const diff = ids.filter((id) => JSON.stringify(pick(after[type]?.[id])) !== JSON.stringify(pick(rows[id])));
    eq(`${type}: every field unchanged (${fields.join(", ")})`, diff.map((id) => ({ id, got: pick(after[type]?.[id]), was: pick(rows[id]) })), []);
  }
}

/** What `backupDatabaseBeforeUpgrade` does in the app, with Node's fs. */
function backupLikeApp(dir: string): string | null {
  const path = `${dir}/${DB}`;
  if (!fs.existsSync(path)) return null;
  const name = backupFileName(Realm.schemaVersion(path), SCHEMA_VERSION);
  if (!name) return null;
  const target = `${dir}/${name}`;
  if (!fs.existsSync(target)) fs.copyFileSync(path, target);
  return name;
}

const openCurrent = (path: string) =>
  new Realm({ path, schemaVersion: SCHEMA_VERSION, schema: Current.schemas as any, onMigration: migrate as any });

const chordShapesOfAllSongs = (realm: Realm) => realm.objects("Song").map((s: any) => s.chordShapes);

eq("current schema version is 4", SCHEMA_VERSION, 4);
eq("Song.strum and SongPart.sheet are optional", [(Current.Song.schema.properties as any).strum, (Current.SongPart.schema.properties as any).sheet], ["string?", "string?"]);
eq("Song has the new optional chordShapes property", (Current.Song.schema.properties as any).chordShapes, "string?");
eq("backup name for a v1 file", backupFileName(1), "musicall.backup-v1.realm");
eq("backup name for a v2 file", backupFileName(2), "musicall.backup-v2.realm");
eq("backup name for a v3 file", backupFileName(3), "musicall.backup-v3.realm");
eq("no backup when the file is already current", backupFileName(SCHEMA_VERSION), null);
eq("no backup on a fresh install (no file)", backupFileName(-1), null);

/* -------------------------------------------------------------------------- */
section("v1 → v4 in one open");
/* -------------------------------------------------------------------------- */
{
  const dir = `${root}/case-v1`;
  fs.mkdirSync(dir, { recursive: true });
  const path = `${dir}/${DB}`;
  const v1 = new Realm({ path, schemaVersion: 1, schema: V1.schemas as any });
  v1.write(() => {
    v1.create("UserProfile", { id: "me", name: "Athos", avatarUri: null, language: "pt", createdAt: d(1) });
    v1.create("Song", { id: "A", title: "Com capa", status: "finished", coverMediaId: "img1", createdAt: d(1), updatedAt: d(1), deletedAt: null });
    v1.create("Song", { id: "B", title: "Duas versões", status: "draft", coverMediaId: null, createdAt: d(2), updatedAt: d(2), deletedAt: null });
    v1.create("Song", { id: "C", title: "Primária na segunda", status: "in_progress", coverMediaId: null, createdAt: d(3), updatedAt: d(3), deletedAt: null });
    v1.create("Song", { id: "D", title: "Imagem sem capa", status: "draft", coverMediaId: null, createdAt: d(4), updatedAt: d(4), deletedAt: null });
    v1.create("MediaAsset", { id: "img1", songId: "A", collectionId: null, type: "image", label: "capa", mime: "image/jpeg", sizeBytes: 10, uri: "file:///a.jpg", createdAt: d(1) });
    v1.create("MediaAsset", { id: "img2", songId: "D", collectionId: null, type: "image", label: "foto", mime: "image/jpeg", sizeBytes: 10, uri: "file:///d.jpg", createdAt: d(4) });
    v1.create("MediaAsset", { id: "aud1", songId: "B", collectionId: null, type: "audio", label: "ideia", mime: "audio/m4a", sizeBytes: 99, durationSec: 12.5, uri: "file:///b.m4a", createdAt: d(2) });
    v1.create("LyricVersion", { id: "B1", songId: "B", label: "v1", content: "[Verso]\nlinha um", isPrimary: false, createdAt: d(2) });
    v1.create("LyricVersion", { id: "B2", songId: "B", label: "v2", content: "[Verso]\nlinha dois", isPrimary: false, createdAt: d(5) });
    v1.create("LyricVersion", { id: "C1", songId: "C", label: "v1", content: "velha", isPrimary: false, createdAt: d(3) });
    v1.create("LyricVersion", { id: "C2", songId: "C", label: "v2", content: "nova", isPrimary: true, createdAt: d(6) });
    v1.create("ChordChart", { id: "CC", songId: "B", label: "Cifra", content: "Am  F  C  G", createdAt: d(2) });
    v1.create("Tablature", { id: "T1", songId: "B", label: "Tab", content: "e|-0-|\nB|-1-|", instrument: null, createdAt: d(2) });
    v1.create("Collection", { id: "AL", type: "album", title: "Mar", description: null, status: "draft", coverMediaId: null, songIds: ["B", "A", "C"], createdAt: d(1), updatedAt: d(1), deletedAt: null });
  });
  const before = dump(v1);
  v1.close();

  eq("Realm.schemaVersion reads the v1 file", Realm.schemaVersion(path), 1);
  const backup = backupLikeApp(dir);
  eq("backup made before the upgrade", backup, "musicall.backup-v1.realm");

  const db = openCurrent(path);
  eq("schema version is now 4", db.schemaVersion, 4);
  // LyricVersion.isPrimary is fixed up on purpose by the v2 step (checked below).
  sameData(db, before, { LyricVersion: ["isPrimary"] });
  eq("audio duration kept", (db.objectForPrimaryKey("MediaAsset", "aud1") as any).durationSec, 12.5);
  eq("album order kept", [...(db.objectForPrimaryKey("Collection", "AL") as any).songIds], ["B", "A", "C"]);
  eq("song with cover becomes Single", (db.objectForPrimaryKey("Song", "A") as any).isSingle, true);
  eq("song with an image becomes Single", (db.objectForPrimaryKey("Song", "D") as any).isSingle, true);
  eq("song without pictures is an album track", (db.objectForPrimaryKey("Song", "B") as any).isSingle, false);
  eq("no primary → oldest version (what v1 showed) is primary", db.objects("LyricVersion").filtered("songId == 'B'").map((l: any) => [l.id, l.isPrimary]), [["B1", true], ["B2", false]]);
  eq("explicit primary stays the only primary", db.objects("LyricVersion").filtered("songId == 'C'").map((l: any) => [l.id, l.isPrimary]), [["C1", false], ["C2", true]]);
  eq("old tab defaults: no part, capo 0, no data", ["partId", "writtenCapo", "data"].map((k) => (db.objectForPrimaryKey("Tablature", "T1") as any)[k]), [null, 0, null]);
  eq("profile gets preview sound default", (db.objectForPrimaryKey("UserProfile", "me") as any).previewSound, "acoustic");
  eq("profile has no hidden chords", [...(db.objectForPrimaryKey("UserProfile", "me") as any).hiddenChords], []);
  eq("v2 tables start empty", [db.objects("SongPart").length, db.objects("LyricAlternative").length, db.objects("CustomChord").length], [0, 0, 0]);
  eq("no song has chosen shapes (chordShapes null)", chordShapesOfAllSongs(db), [null, null, null, null]);
  eq("songs' sheet settings start empty", db.objects("Song").map((s: any) => s.sheetCfg), [null, null, null, null]);
  db.close();

  const bk = new Realm({ path: `${dir}/${backup}`, schemaVersion: 1, schema: V1.schemas as any, readOnly: true });
  eq("v1 backup still opens as v1 and holds every song", [bk.schemaVersion, bk.objects("Song").length, bk.objects("LyricVersion").length], [1, 4, 4]);
  bk.close();

  eq("no second backup once current", backupLikeApp(dir), null);
  const again = openCurrent(path);
  eq("reopening v4 changes nothing", again.objects("Song").length, 4);
  again.close();
}

/* -------------------------------------------------------------------------- */
section("v2 → v4");
/* -------------------------------------------------------------------------- */
{
  const dir = `${root}/case-v2`;
  fs.mkdirSync(dir, { recursive: true });
  const path = `${dir}/${DB}`;
  const v2 = new Realm({ path, schemaVersion: 2, schema: V2.schemas as any });
  const progressions = JSON.stringify([{ section: "Refrão", chords: ["Am", "F", "C", "G"] }]);
  v2.write(() => {
    v2.create("UserProfile", { id: "me", name: "Athos", avatarUri: "file:///avatar.jpg", language: "en", previewSound: "piano", hiddenChords: ["C/G", "Dsus2"], createdAt: d(1) });
    v2.create("Song", { id: "S1", title: "Single com tudo", status: "finished", key: "G", bpm: 92, timeSignature: "6/8", genre: "MPB", notes: "intro suave", isFavorite: true, coverMediaId: "img1", isSingle: true, sheetCfg: '{"paper":"a4","cols":2}', createdAt: d(1), updatedAt: d(9), deletedAt: null });
    v2.create("Song", { id: "S2", title: "Faixa do álbum", status: "in_progress", key: null, bpm: null, timeSignature: null, genre: null, notes: null, isFavorite: false, coverMediaId: null, isSingle: false, sheetCfg: null, createdAt: d(2), updatedAt: d(3), deletedAt: null });
    v2.create("Song", { id: "S3", title: "Na lixeira", status: "draft", coverMediaId: null, isSingle: false, sheetCfg: null, createdAt: d(3), updatedAt: d(4), deletedAt: d(5) });
    v2.create("SongPart", { id: "P1", songId: "S1", name: "Base", color: "#c25e44", position: 0, capo: 2, tuningId: "dropD", chords: ["G", "C", "D/F#", "Em7"], progressions: "[]", isSheet: true, createdAt: d(1) });
    v2.create("SongPart", { id: "P2", songId: "S1", name: "Solo", color: "#8fb8de", position: 1, capo: 0, tuningId: "standard", chords: ["Am", "F"], progressions, isSheet: false, createdAt: d(1) });
    v2.create("SongPart", { id: "P3", songId: "S2", name: "Base", color: "#c25e44", position: 0, capo: 0, tuningId: "standard", chords: [], progressions: "[]", isSheet: true, createdAt: d(2) });
    v2.create("LyricVersion", { id: "L1", songId: "S1", label: "Principal", content: "[Verso]\n[G]Linha um [C]dois\n[Refrão]\n[Am]lá [F]vai", isPrimary: true, createdAt: d(1) });
    v2.create("LyricVersion", { id: "L2", songId: "S1", label: "rascunho", content: "versão antiga", isPrimary: false, createdAt: d(2) });
    v2.create("LyricVersion", { id: "L3", songId: "S2", label: "Principal", content: "só letra", isPrimary: true, createdAt: d(2) });
    v2.create("LyricAlternative", { id: "A1", songId: "S1", anchorText: "Linha um", start: 8, end: 16, label: "alt", text: "Outra linha", isFavorite: true, createdAt: d(3) });
    v2.create("LyricAlternative", { id: "A2", songId: "S1", anchorText: "Linha um", start: 8, end: 16, label: "alt 2", text: "Mais uma", isFavorite: false, createdAt: d(4) });
    v2.create("CustomChord", { id: "K1", name: "Cadd9", frets: "-1,3,2,0,3,3", barreFret: null, barreFrom: null, createdAt: d(1) });
    v2.create("CustomChord", { id: "K2", name: "F", frets: "1,3,3,2,1,1", barreFret: 1, barreFrom: 0, createdAt: d(2) });
    v2.create("ChordChart", { id: "CC", songId: "S2", label: "Cifra", content: "Am  F  C  G", createdAt: d(2) });
    v2.create("Tablature", { id: "T1", songId: "S1", label: "Riff", content: "e|-3-2-0-|", instrument: "guitar", partId: "P2", writtenCapo: 2, data: '{"events":[{"s":5,"f":3}]}', createdAt: d(3) });
    v2.create("Tablature", { id: "T2", songId: "S2", label: "Tab antiga", content: "E|-0-|", instrument: null, partId: null, writtenCapo: 0, data: null, createdAt: d(4) });
    v2.create("MediaAsset", { id: "img1", songId: "S1", collectionId: null, type: "image", label: "capa", mime: "image/jpeg", sizeBytes: 2048, uri: "file:///s1.jpg", createdAt: d(1) });
    v2.create("MediaAsset", { id: "aud1", songId: "S2", collectionId: null, type: "audio", label: "demo", mime: "audio/m4a", sizeBytes: 4096, durationSec: 33.3, uri: "file:///s2.m4a", createdAt: d(2) });
    v2.create("MediaAsset", { id: "imgAL", songId: null, collectionId: "AL", type: "image", label: "capa do disco", mime: "image/png", sizeBytes: 512, uri: "file:///al.png", createdAt: d(2) });
    v2.create("Collection", { id: "AL", type: "ep", title: "Primeiro", description: "Primeiro disco", status: "in_progress", coverMediaId: "imgAL", songIds: ["S2", "S1"], createdAt: d(1), updatedAt: d(6), deletedAt: null });
  });
  const before = dump(v2);
  v2.close();

  eq("Realm.schemaVersion reads the v2 file", Realm.schemaVersion(path), 2);
  const backup = backupLikeApp(dir);
  eq("backup made before the upgrade", backup, "musicall.backup-v2.realm");
  eq("backup file is a full copy", fs.statSync(`${dir}/${backup}`).size, fs.statSync(path).size);

  const db = openCurrent(path);
  eq("schema version is now 4", db.schemaVersion, 4);
  sameData(db, before);
  eq("part chords kept in order", [...(db.objectForPrimaryKey("SongPart", "P1") as any).chords], ["G", "C", "D/F#", "Em7"]);
  eq("part progressions kept", (db.objectForPrimaryKey("SongPart", "P2") as any).progressions, progressions);
  eq("hidden chords kept", [...(db.objectForPrimaryKey("UserProfile", "me") as any).hiddenChords], ["C/G", "Dsus2"]);
  eq("tab data, part and capo kept", ["partId", "writtenCapo", "data"].map((k) => (db.objectForPrimaryKey("Tablature", "T1") as any)[k]), ["P2", 2, '{"events":[{"s":5,"f":3}]}']);
  eq("trashed song stays in the trash", (db.objectForPrimaryKey("Song", "S3") as any).deletedAt?.toISOString(), d(5).toISOString());
  eq("no song has chosen shapes (chordShapes null)", chordShapesOfAllSongs(db), [null, null, null]);
  eq("reader returns {} for a song without choices", getSongChordShapes(db.objectForPrimaryKey("Song", "S1") as any), {});

  // The new repository writes work on a migrated database and keep the JSON tidy.
  const s1 = () => db.objectForPrimaryKey("Song", "S1") as any;
  setSongChordShape(db, "S1", "G", "320033");
  setSongChordShape(db, "S1", "C", "x35553");
  eq("choices stored with sorted keys", s1().chordShapes, '{"C":"x35553","G":"320033"}');
  eq("reader returns the choices", getSongChordShapes(s1()), { C: "x35553", G: "320033" });
  setSongChordShape(db, "S1", "G", "3 5 5 4 3 3");
  eq("choosing again replaces", getSongChordShapes(s1()).G, "3 5 5 4 3 3");
  setSongChordShape(db, "S1", "G", null);
  eq("null removes the entry", s1().chordShapes, '{"C":"x35553"}');
  setSongChordShape(db, "S1", "C", null);
  eq("removing the last entry stores null", s1().chordShapes, null);
  setSongChordShape(db, "S1", "Am", "x02210");
  eq("other song fields untouched by the shape writes", [s1().title, s1().sheetCfg, s1().isSingle, s1().key], ["Single com tudo", '{"paper":"a4","cols":2}', true, "G"]);
  eq("malformed JSON reads as no choices", getSongChordShapes({ chordShapes: "{oops" }), {});
  db.close();

  const bk = new Realm({ path: `${dir}/${backup}`, schemaVersion: 2, schema: V2.schemas as any, readOnly: true });
  eq("v2 backup still opens as v2", bk.schemaVersion, 2);
  eq("v2 backup holds every object", JSON.stringify(dump(bk)), JSON.stringify(before));
  bk.close();

  eq("no second backup once current", backupLikeApp(dir), null);
  const again = openCurrent(path);
  eq("reopening v4 keeps the chosen shape", (again.objectForPrimaryKey("Song", "S1") as any).chordShapes, '{"Am":"x02210"}');
  eq("reopening v4 changes nothing else", [again.objects("Song").length, again.objects("SongPart").length, again.objects("Tablature").length], [3, 3, 2]);
  again.close();
}

/* -------------------------------------------------------------------------- */
section("v3 → v4 (what is on the phone)");
/* -------------------------------------------------------------------------- */
{
  const dir = `${root}/case-v3`;
  fs.mkdirSync(dir, { recursive: true });
  const path = `${dir}/${DB}`;
  const v3 = new Realm({ path, schemaVersion: 3, schema: V3.schemas as any });
  const BASE = "[Verso]\n[[Am]]Linha um [[C]]dois\n\n[Refrão]\n[[F]]lá vai";
  v3.write(() => {
    v3.create("UserProfile", { id: "me", name: "Athos", avatarUri: "file:///avatar.jpg", language: "en", previewSound: "acoustic", hiddenChords: ["C/G"], createdAt: d(1) });
    v3.create("Song", { id: "S1", title: "Com partes", status: "finished", key: "Am", bpm: 92, isSingle: true, sheetCfg: '{"cols":2}', chordShapes: '{"Am":"x02210"}', coverMediaId: null, createdAt: d(1), updatedAt: d(9), deletedAt: null });
    v3.create("Song", { id: "S2", title: "Sem partes", status: "draft", isSingle: false, createdAt: d(2), updatedAt: d(3), deletedAt: null });
    v3.create("SongPart", { id: "P1", songId: "S1", name: "Base", color: "#c25e44", position: 0, capo: 2, tuningId: "dropD", chords: ["Am"], progressions: "[]", isSheet: true, createdAt: d(1) });
    v3.create("SongPart", { id: "P2", songId: "S1", name: "Solo", color: "#8fb8de", position: 1, capo: 0, tuningId: "standard", chords: ["Em"], progressions: '[{"section":"Refrão","chords":["Em","D"]}]', isSheet: false, createdAt: d(1) });
    v3.create("LyricVersion", { id: "L1", songId: "S1", label: "Principal", content: BASE, isPrimary: true, createdAt: d(1) });
    v3.create("LyricVersion", { id: "L2", songId: "S1", label: "antiga", content: "outra", isPrimary: false, createdAt: d(2) });
    v3.create("LyricAlternative", { id: "A1", songId: "S1", anchorText: "Linha um", start: 0, end: 8, label: "alt", text: "Outra", isFavorite: true, createdAt: d(3) });
    v3.create("Tablature", { id: "T1", songId: "S1", label: "Riff", content: "e|-3-|", instrument: null, partId: "P2", writtenCapo: 0, data: null, createdAt: d(3) });
    v3.create("MediaAsset", { id: "aud1", songId: "S1", collectionId: null, type: "audio", label: "demo", mime: "audio/m4a", sizeBytes: 4096, durationSec: 33.3, uri: "file:///s2.m4a", createdAt: d(2) });
    v3.create("Collection", { id: "AL", type: "album", title: "Disco", description: null, status: "draft", coverMediaId: null, songIds: ["S2", "S1"], createdAt: d(1), updatedAt: d(6), deletedAt: null });
    v3.create("CustomChord", { id: "K1", name: "Cadd9", frets: "-1,3,2,0,3,3", barreFret: null, barreFrom: null, createdAt: d(1) });
  });
  const before = dump(v3);
  v3.close();
  eq("backup made before the upgrade", backupLikeApp(dir), "musicall.backup-v3.realm");

  const db = openCurrent(path);
  eq("schema version is now 4", db.schemaVersion, 4);
  sameData(db, before);
  const part = (id: string) => db.objectForPrimaryKey("SongPart", id) as any;
  const base = () => (db.objectForPrimaryKey("LyricVersion", "L1") as any).content as string;
  eq("strum and part sheets start null", [...db.objects("Song").map((s: any) => s.strum), part("P1").sheet, part("P2").sheet], [null, null, null, null]);

  // Parts' Sheets on a migrated database.
  saveSheet(db, "S1", BASE.replace("dois", "três"));
  eq("editing the lyrics doesn't start other parts", [base(), part("P2").sheet], [BASE.replace("dois", "três"), null]);
  startPartSheet(db, "P2", "copy");
  eq("copy: main part's chords, capo and tuning", [part("P2").sheet, part("P2").capo, part("P2").tuningId], [base(), 2, "dropD"]);
  startPartSheet(db, "P1", "empty");
  eq("the main part is never given a second sheet", part("P1").sheet, null);
  const solo = part("P2").sheet.replace("[[F]]", "[[Dm]]");
  saveSheet(db, "S1", solo, "P2");
  eq("a chord changed in a part stays in that part", [part("P2").sheet, base()], [solo, BASE.replace("dois", "três")]);
  const undo = saveSheet(db, "S1", solo.replace("lá vai", "lá vou"), "P2");
  eq("a word changed in a part changes in the song, with its own chords", base(), BASE.replace("dois", "três").replace("lá vai", "lá vou"));
  restoreSheets(db, "S1", undo);
  eq("undo restores every part", [part("P2").sheet, base()], [solo, BASE.replace("dois", "três")]);
  const p3 = (createPart(db, "S1", "Violão") as any).id;
  startPartSheet(db, p3, "empty");
  eq("empty: lyrics without chords", part(p3).sheet, "[Verso]\nLinha um três\n\n[Refrão]\nlá vai");
  const undo2 = saveSheet(db, "S1", "[Refrão]\n[[F]]lá vai");
  eq("a section deleted in the main part leaves all of them", [part("P2").sheet, part(p3).sheet], ["[Refrão]\n[[Dm]]lá vai", "[Refrão]\nlá vai"]);
  restoreSheets(db, "S1", undo2);
  eq("undo brings back its chords in every part", part("P2").sheet, solo);
  setSongStrum(db, "S1", { all: "A.DU.UDU", chorus: "D......." });
  eq("strum saved", (db.objectForPrimaryKey("Song", "S1") as any).strum, '{"all":"A.DU.UDU","chorus":"D......."}');
  setSongStrum(db, "S1", { all: "D......." });
  eq("one strum is stored as null", (db.objectForPrimaryKey("Song", "S1") as any).strum, null);
  eq("old lyric version untouched", (db.objectForPrimaryKey("LyricVersion", "L2") as any).content, "outra");
  eq("the other song untouched", (db.objectForPrimaryKey("Song", "S2") as any).title, "Sem partes");
  db.close();

  const bk = new Realm({ path: `${dir}/musicall.backup-v3.realm`, schemaVersion: 3, schema: V3.schemas as any, readOnly: true });
  eq("v3 backup holds every object", JSON.stringify(dump(bk)), JSON.stringify(before));
  bk.close();
}

console.log(`\n${checks} checks — ` + (fails ? `${fails} FAILED` : "ALL PASSED"));
process.exit(fails ? 1 : 0);
