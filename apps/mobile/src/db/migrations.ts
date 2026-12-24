/**
 * Schema migrations, kept free of React Native imports so they can be
 * exercised against real v1/v2 database files in Node
 * (see scripts/migration-test).
 */
import type { Realm } from "realm";

/** Current schema version — bump it with every schema change (history in realm.ts). */
export const SCHEMA_VERSION = 4;

/**
 * Name of the pre-upgrade copy of a database at `fileVersion`, or null when
 * no upgrade is about to happen (no file yet, or already current). Every
 * version bump gets its own copy: `musicall.backup-v1.realm`,
 * `musicall.backup-v2.realm`, …
 */
export function backupFileName(fileVersion: number, targetVersion: number = SCHEMA_VERSION): string | null {
  if (fileVersion < 0 || fileVersion >= targetVersion) return null;
  return `musicall.backup-v${fileVersion}.realm`;
}

/**
 * Runs every step the file still needs, oldest first, so a v1 file goes
 * straight to the current version in one open. Steps only ever add or fill
 * in data — nothing is deleted or renamed.
 */
export function migrate(oldRealm: Realm, newRealm: Realm): void {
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

    // Realm does not apply schema defaults to rows that already exist: new
    // non-optional fields come out as "" / 0 / false. Set the real defaults.
    for (const profile of newRealm.objects<{ previewSound: string }>("UserProfile")) {
      if (!profile.previewSound) profile.previewSound = "acoustic";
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

  if (oldRealm.schemaVersion < 3) {
    // v3 adds the optional Song.chordShapes. Existing songs keep it null:
    // every chord goes on showing its default shape until the user picks one.
  }

  if (oldRealm.schemaVersion < 4) {
    // v4 adds the optional Song.strum and SongPart.sheet. Both stay null: songs
    // keep one strum per chord, and parts have nothing in the Sheet until the
    // user starts them.
  }
}
