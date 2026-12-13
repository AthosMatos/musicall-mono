/**
 * The app's Realm context. `RealmProvider` opens (and creates on first launch)
 * a single local database file; `useQuery`/`useObject` return *live* results,
 * so screens re-render on write without any cache invalidation.
 *
 * Schema history — every change must be additive and come with a migration
 * step below. NEVER set `deleteRealmIfMigrationNeeded`: the songs on the
 * user's phone exist nowhere else.
 *
 *   1  initial local-first schema
 *   2  SongPart, LyricAlternative, CustomChord; Song.isSingle/sheetCfg;
 *      Tablature.partId/writtenCapo/data; UserProfile.previewSound/hiddenChords
 */
import { createRealmContext } from "@realm/react";
import { Directory, File } from "expo-file-system";
import { Realm } from "realm";
import { schemas } from "./schemas";

export const SCHEMA_VERSION = 2;
export const DB_FILE = "musicall.realm";

function migrate(oldRealm: Realm, newRealm: Realm): void {
  if (oldRealm.schemaVersion < 2) {
    // Songs that already had their own picture were, in practice, singles:
    // keep their cover and Images tab visible after the upgrade.
    const imageOwners = new Set<string>();
    for (const asset of newRealm.objects<{ songId: string | null; type: string }>("MediaAsset")) {
      if (asset.songId && asset.type === "image") imageOwners.add(asset.songId);
    }
    for (const song of newRealm.objects<{ id: string; coverMediaId: string | null; isSingle: boolean }>(
      "Song"
    )) {
      song.isSingle = !!song.coverMediaId || imageOwners.has(song.id);
    }

    // The app now shows only the primary lyric version. Make sure each song
    // has exactly the one v1 was displaying (first primary, else the oldest).
    // Other versions are kept untouched in the database.
    const bySong = new Map<string, { isPrimary: boolean; createdAt: Date }[]>();
    for (const version of newRealm.objects<{ songId: string; isPrimary: boolean; createdAt: Date }>(
      "LyricVersion"
    )) {
      const list = bySong.get(version.songId) ?? [];
      list.push(version);
      bySong.set(version.songId, list);
    }
    for (const versions of bySong.values()) {
      versions.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const shown = versions.find((v) => v.isPrimary) ?? versions[0];
      for (const v of versions) v.isPrimary = v === shown;
    }
  }
}

export const { RealmProvider, useRealm, useQuery, useObject } = createRealmContext({
  schema: schemas,
  schemaVersion: SCHEMA_VERSION,
  path: DB_FILE,
  onMigration: migrate,
});

/**
 * Before the first launch of a version with a newer schema, copy the database
 * file aside (`musicall.backup-v<old>.realm`) while it is still closed. If a
 * migration ever went wrong, the user's songs can be restored from it.
 * Must run before `RealmProvider` mounts. Never throws.
 */
export function backupDatabaseBeforeUpgrade(): void {
  try {
    const dir = Realm.defaultPath.slice(0, Realm.defaultPath.lastIndexOf("/"));
    const path = `${dir}/${DB_FILE}`;
    const current = Realm.schemaVersion(path);
    if (current < 0 || current >= SCHEMA_VERSION) return;
    const source = new File(`file://${path}`);
    if (!source.exists) return;
    const target = new File(new Directory(`file://${dir}`), `musicall.backup-v${current}.realm`);
    if (target.exists) return;
    source.copy(target);
  } catch {
    // A failed backup must never block opening the database.
  }
}

export * from "./schemas";
