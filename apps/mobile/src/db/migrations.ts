/**
 * Schema migrations, kept free of React Native imports so they can be
 * exercised against a real v1 database file in Node (see db/__tests__).
 */
import type { Realm } from "realm";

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
}
