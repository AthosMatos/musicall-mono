import { ensureSongParts, LyricVersion, SongPart, useQuery, useRealm } from "@/db";
import { selectedPartAtom } from "@/atoms/parts";
import { useAtom } from "jotai";
import { useEffect, useMemo } from "react";

/**
 * The song's parts (Base, Solo, …), created on first use, plus the selected
 * one. The selection is shared by the song's tabs, so switching to Solo in the
 * Sheet also shows Solo in Chords and Tab; it lasts until the app closes.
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

  const [selection, setSelection] = useAtom(selectedPartAtom);
  const selectedId = selection[songId] ?? null;
  const select = (id: string) => setSelection((prev) => ({ ...prev, [songId]: id }));
  const list = useMemo(() => [...parts], [parts]);
  const sheetPart = list.find((p) => p.isSheet) ?? list[0] ?? null;
  const selected = list.find((p) => p.id === selectedId) ?? sheetPart;
  return { parts: list, selected, select, sheetPart };
}

/**
 * The selected part's Sheet. `started` is false when the part has nothing in
 * the Sheet yet; `text` and `part` are then the main part's.
 */
export function usePartSheet(songId: string) {
  const { text: base } = useSheetText(songId);
  const { parts, selected, select, sheetPart } = useSongParts(songId);
  const started = !selected || selected.isSheet || selected.sheet != null;
  return {
    text: started && selected && !selected.isSheet ? (selected.sheet ?? base) : base,
    part: started ? selected : sheetPart,
    started,
    parts,
    selected,
    select,
    sheetPart,
  };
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
