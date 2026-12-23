/**
 * "Add to album", from the song: every album with a check on the ones that
 * already have it. Tapping one adds or removes the song right away; a new album
 * can be created here with the song in it.
 */
import AppModal from "@/components/ui/modal";
import { CoverArt } from "@/components/ui/ui";
import {
  addSongToCollection,
  Collection,
  createCollection,
  NOT_TRASHED,
  removeSongFromCollection,
  Song,
  useCollectionCovers,
  useQuery,
  useRealm,
} from "@/db";
import { collectionCover } from "@/lib/model";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";

export function AddToAlbumModal({ songId, visible, onClose }: { songId: string; visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const realm = useRealm();
  const coverFor = useCollectionCovers();
  const albums = useQuery({ type: Collection, query: (c) => c.filtered(`${NOT_TRASHED} SORT(updatedAt DESC)`) });
  const songs = useQuery({ type: Song, query: (c) => c.filtered(NOT_TRASHED) });
  const live = new Set(songs.map((s) => s.id));
  // Kept as it was on opening: adding a song touches the album, which would
  // otherwise jump to the top under the finger.
  const [order, setOrder] = useState<string[]>([]);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    if (!visible) return;
    setOrder(albums.map((a) => a.id));
    setNaming(false);
    setName("");
    // Only on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  const rows = [...albums].sort((a, b) => rank(a.id) - rank(b.id));

  function toggle(album: Collection) {
    if (album.songIds.includes(songId)) removeSongFromCollection(realm, album.id, songId);
    else addSongToCollection(realm, album.id, songId);
  }

  function create() {
    const created = createCollection(realm, { type: "album", title: name.trim() || t("albums.newDefaultTitle") });
    addSongToCollection(realm, created.id, songId);
    setNaming(false);
    setName("");
  }

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={t("song.addToAlbum")}
      footer={
        naming ? (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <TextInput
              value={name}
              onChangeText={setName}
              autoFocus
              placeholder={t("albums.newDefaultTitle")}
              placeholderTextColor={colors.faint}
              selectionColor={colors.accent}
              returnKeyType="done"
              onSubmitEditing={create}
              style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface, color: colors.ink, paddingHorizontal: 12, fontFamily: fonts.ui, fontSize: 15 }}
            />
            <Pressable onPress={create} accessibilityRole="button" style={{ height: 46, paddingHorizontal: 18, borderRadius: 12, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>{t("song.createAlbum")}</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => setNaming(true)} accessibilityRole="button" style={{ height: 46, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDashed, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="add" size={17} color={colors.ink3} />
            <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: colors.ink3 }}>{t("albums.new")}</Text>
          </Pressable>
        )
      }
    >
      <View style={{ gap: 4 }}>
        {rows.length === 0 && <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.meta, paddingVertical: 8 }}>{t("song.noAlbums")}</Text>}
        {rows.map((album) => {
          const has = album.songIds.includes(songId);
          return (
            <Pressable
              key={album.id}
              onPress={() => toggle(album)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: has }}
              accessibilityLabel={album.title}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 }}
            >
              <CoverArt variant={collectionCover(album)} uri={coverFor(album)} style={{ width: 44, height: 44, borderRadius: 9 }} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontFamily: fonts.uiMedium, fontSize: 15, color: colors.ink }}>{album.title}</Text>
                <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta, marginTop: 2 }}>
                  {t("album.trackCount", { count: album.songIds.filter((id) => live.has(id)).length })}
                </Text>
              </View>
              <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: has ? 0 : 1.5, borderColor: colors.borderDrag, backgroundColor: has ? colors.accent : "transparent", alignItems: "center", justifyContent: "center" }}>
                {has && <Ionicons name="checkmark" size={15} color={colors.onAccent} />}
              </View>
            </Pressable>
          );
        })}
      </View>
    </AppModal>
  );
}
