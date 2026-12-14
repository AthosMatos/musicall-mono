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
import { migrate } from "./migrations";
import { schemas } from "./schemas";

export const SCHEMA_VERSION = 2;
export const DB_FILE = "musicall.realm";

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
