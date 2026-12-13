import { ensureSongParts, LyricVersion, SongPart, useQuery, useRealm } from "@/db";
import { useEffect, useMemo, useState } from "react";

/**
 * The song's parts (Base, Solo, …), created on first use, plus which one is
 * selected on this screen. The selection is screen state on purpose: Chords
 * and Tab each remember their own.
 */
export function useSongParts(songId: string) {
  const realm = useRealm();
  const parts = useQuery(
    { type: SongPart, query: (c) => c.filtered("songId == $0 SORT(position ASC, createdAt ASC)", songId) },
    [songId]
  );
  useEffect(() => {
    if (songId && parts.length === 0) ensureSongParts(realm, songId);
  }, [realm, songId, parts.length]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = useMemo(() => [...parts], [parts]);
  const selected = list.find((p) => p.id === selectedId) ?? list[0] ?? null;
  const sheetPart = list.find((p) => p.isSheet) ?? list[0] ?? null;
  return { parts: list, selected, select: setSelectedId, sheetPart };
}

/** The song's sheet markup (the primary lyric version's content). */
export function useSheetText(songId: string): { text: string; versionId: string | null } {
  const versions = useQuery(
    { type: LyricVersion, query: (c) => c.filtered("songId == $0 SORT(createdAt ASC)", songId) },
    [songId]
  );
  const primary = versions.find((v) => v.isPrimary) ?? versions[0] ?? null;
  return { text: primary?.content ?? "", versionId: primary?.id ?? null };
}
