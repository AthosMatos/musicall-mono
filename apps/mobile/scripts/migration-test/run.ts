import Realm from "realm";
import * as fs from "fs";
import * as V1 from "./v1/schemas";
import * as V2 from "../../src/db/schemas";
import { migrate } from "../../src/db/migrations";

const dir = process.argv[2];
const path = dir + "/test.realm";
for (const f of fs.readdirSync(dir)) if (f.startsWith("test.realm")) fs.rmSync(dir + "/" + f, { recursive: true, force: true });
let fails = 0;
const eq = (name: string, a: unknown, b: unknown) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : ` → got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`)); };

const d = (n: number) => new Date(2026, 0, n);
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
const before = {
  songs: v1.objects("Song").length, lyrics: v1.objects("LyricVersion").map((l: any) => l.content), media: v1.objects("MediaAsset").map((m: any) => m.uri),
  chart: (v1.objectForPrimaryKey("ChordChart", "CC") as any).content, tab: (v1.objectForPrimaryKey("Tablature", "T1") as any).content,
  album: [...(v1.objectForPrimaryKey("Collection", "AL") as any).songIds],
};
v1.close();

eq("Realm.schemaVersion reads the v1 file", Realm.schemaVersion(path), 1);

const v2 = new Realm({ path, schemaVersion: 2, schema: V2.schemas as any, onMigration: migrate as any });
eq("schema version is now 2", v2.schemaVersion, 2);
eq("no song lost", v2.objects("Song").length, before.songs);
eq("every lyric text kept", v2.objects("LyricVersion").map((l: any) => l.content), before.lyrics);
eq("every media file reference kept", v2.objects("MediaAsset").map((m: any) => m.uri), before.media);
eq("audio duration kept", (v2.objectForPrimaryKey("MediaAsset", "aud1") as any).durationSec, 12.5);
eq("chord chart text kept", (v2.objectForPrimaryKey("ChordChart", "CC") as any).content, before.chart);
eq("tab text kept", (v2.objectForPrimaryKey("Tablature", "T1") as any).content, before.tab);
eq("album order kept", [...(v2.objectForPrimaryKey("Collection", "AL") as any).songIds], before.album);
eq("song with cover becomes Single", (v2.objectForPrimaryKey("Song", "A") as any).isSingle, true);
eq("song with an image becomes Single", (v2.objectForPrimaryKey("Song", "D") as any).isSingle, true);
eq("song without pictures is an album track", (v2.objectForPrimaryKey("Song", "B") as any).isSingle, false);
eq("no primary → oldest version (what v1 showed) is primary", v2.objects("LyricVersion").filtered("songId == 'B'").map((l: any) => [l.id, l.isPrimary]), [["B1", true], ["B2", false]]);
eq("explicit primary stays the only primary", v2.objects("LyricVersion").filtered("songId == 'C'").map((l: any) => [l.id, l.isPrimary]), [["C1", false], ["C2", true]]);
eq("old tab defaults: no part, capo 0, no data", ["partId", "writtenCapo", "data"].map((k) => (v2.objectForPrimaryKey("Tablature", "T1") as any)[k]), [null, 0, null]);
eq("profile gets preview sound default", (v2.objectForPrimaryKey("UserProfile", "me") as any).previewSound, "acoustic");
eq("profile name kept", (v2.objectForPrimaryKey("UserProfile", "me") as any).name, "Athos");
eq("new tables start empty", [v2.objects("SongPart").length, v2.objects("LyricAlternative").length, v2.objects("CustomChord").length], [0, 0, 0]);
v2.close();

const again = new Realm({ path, schemaVersion: 2, schema: V2.schemas as any, onMigration: migrate as any });
eq("reopening v2 changes nothing", again.objects("Song").length, before.songs);
again.close();
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
