/**
 * "Editar música": title, status, key, BPM and whether the song is a Single.
 * A Single keeps its own cover and Images tab; any other song uses the cover
 * of the album it belongs to.
 */
import AppModal from "@/components/ui/modal";
import { Collection, Song, updateSong, useQuery, useRealm, useSongCovers } from "@/db";
import { songStatusLabel } from "@/lib/model";
import { colors, fonts } from "@/theme";
import type { SongStatus } from "@monorepo/core";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";

const STATUSES: SongStatus[] = ["draft", "in_progress", "finished"];

export function SongEditModal({ song, visible, onClose }: { song: Song; visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const realm = useRealm();
  const coverOf = useSongCovers();
  const collections = useQuery({ type: Collection, query: (c) => c.filtered("deletedAt == null SORT(createdAt ASC)") });
  const owner = collections.find((c) => c.songIds.includes(song.id));
  const [title, setTitle] = useState(song.title);
  const [status, setStatus] = useState<SongStatus>(song.status);
  const [key, setKey] = useState(song.key ?? "");
  const [bpm, setBpm] = useState(song.bpm != null ? String(song.bpm) : "");
  const [single, setSingle] = useState(song.isSingle);

  useEffect(() => {
    if (!visible) return;
    setTitle(song.title);
    setStatus(song.status);
    setKey(song.key ?? "");
    setBpm(song.bpm != null ? String(song.bpm) : "");
    setSingle(song.isSingle);
  }, [visible, song]);

  function save() {
    const parsedBpm = parseInt(bpm, 10);
    updateSong(realm, song.id, {
      title: title.trim() || song.title,
      status,
      key: key.trim() || null,
      bpm: Number.isFinite(parsedBpm) ? parsedBpm : null,
      isSingle: single,
    });
    onClose();
  }

  const albumCover = owner ? coverOf({ ...song, isSingle: false } as Song) : null;

  return (
    <AppModal visible={visible} onClose={onClose} title={t("sheet.songEdit.heading")}>
      <View style={{ gap: 12 }}>
        <Field label={t("sheet.songEdit.title")}>
          <TextInput value={title} onChangeText={setTitle} style={input} selectionColor={colors.accent} />
        </Field>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Field label={t("sheet.songEdit.key")} style={{ flex: 1 }}>
            <TextInput value={key} onChangeText={setKey} autoCapitalize="none" placeholder="Am" placeholderTextColor={colors.faint} style={input} selectionColor={colors.accent} />
          </Field>
          <Field label="BPM" style={{ flex: 1 }}>
            <TextInput value={bpm} onChangeText={setBpm} keyboardType="number-pad" placeholder="92" placeholderTextColor={colors.faint} style={input} selectionColor={colors.accent} />
          </Field>
        </View>
        <Field label={t("sheet.songEdit.status")}>
          <Segmented
            options={STATUSES.map((s) => ({ id: s, label: songStatusLabel(s, t) }))}
            value={status}
            onChange={(v) => setStatus(v as SongStatus)}
          />
        </Field>
        <Field label={t("sheet.songEdit.type")}>
          <Segmented
            options={[
              { id: "track", label: t("sheet.songEdit.typeTrack") },
              { id: "single", label: t("sheet.songEdit.typeSingle") },
            ]}
            value={single ? "single" : "track"}
            onChange={(v) => setSingle(v === "single")}
          />
        </Field>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center", padding: 12, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong }}>
          {single ? (
            <View style={{ width: 56, height: 56, borderRadius: 8, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDashed, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: colors.meta, fontSize: 20 }}>+</Text>
            </View>
          ) : albumCover ? (
            <Image source={{ uri: albumCover }} style={{ width: 56, height: 56, borderRadius: 8 }} contentFit="cover" />
          ) : (
            <View style={{ width: 56, height: 56, borderRadius: 8, backgroundColor: colors.surfaceAlt }} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.uiMedium, fontSize: 15, color: colors.ink }}>
              {single ? t("sheet.songEdit.ownCover") : t("sheet.songEdit.albumCover")}
            </Text>
            <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta, marginTop: 2 }}>
              {single
                ? t("sheet.songEdit.singleHint")
                : owner
                  ? t("sheet.songEdit.albumHint", { album: owner.title })
                  : t("sheet.songEdit.noAlbumHint")}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
          <Pressable onPress={onClose} style={[button, { borderWidth: 1, borderColor: colors.borderStrong }]}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 15, color: colors.ink3 }}>{t("common.cancel")}</Text>
          </Pressable>
          <Pressable onPress={save} style={[button, { backgroundColor: colors.accent }]}>
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>{t("common.save")}</Text>
          </Pressable>
        </View>
      </View>
    </AppModal>
  );
}

function Field({ label, children, style }: { label: string; children: React.ReactNode; style?: object }) {
  return (
    <View style={[{ gap: 6 }, style]}>
      <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta }}>{label}</Text>
      {children}
    </View>
  );
}

export function Segmented({
  options,
  value,
  onChange,
}: {
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", padding: 3, borderRadius: 11, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong }}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={{ flex: 1, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.surfaceActive : "transparent" }}
          >
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 13, color: on ? colors.ink : colors.meta }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const input = {
  height: 44,
  borderRadius: 10,
  borderWidth: 1,
  borderColor: colors.borderStrong,
  backgroundColor: colors.surface,
  color: colors.ink,
  paddingHorizontal: 12,
  fontFamily: fonts.ui,
  fontSize: 15,
};

const button = { flex: 1, height: 46, borderRadius: 12, alignItems: "center" as const, justifyContent: "center" as const };
