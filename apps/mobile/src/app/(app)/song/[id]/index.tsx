import { AddToAlbumModal } from "@/components/song/add-to-album-modal";
import { SongEditModal } from "@/components/song/song-edit-modal";
import { BackButton } from "@/components/ui/back-button";
import AppDropDown from "@/components/ui/dropDown";
import { formatTime, MetaChip, PlayButton, StatusPill, Waveform } from "@/components/ui/ui";
import { deleteMediaAsset, MediaAsset, Song, trashSong, useObject, useQuery, useRealm } from "@/db";
import { ChordsPanel } from "@/features/chords/chords-panel";
import { LyricsView } from "@/features/lyrics/lyrics-view";
import { PaperView } from "@/features/sheet/paper-view";
import { SheetView } from "@/features/sheet/sheet-view";
import { TabsPanel } from "@/features/tabs/tabs-panel";
import { useAudioPlayback } from "@/hooks/useAudioPlayback";
import { useSheetText, useSongParts } from "@/hooks/useSongParts";
import { formatDuration, songStatusLabel, waveformSamples } from "@/lib/model";
import { useAudioImport } from "@/media/audio";
import { deleteFile } from "@/media/files";
import { useImageImport } from "@/media/images";
import { TUNINGS } from "@/music/notes";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { CollapseContext, useCollapseWith } from "@/features/song/collapse";

type Tab = "lyrics" | "sheet" | "chords" | "tab" | "audio" | "images";

/** i18n key of each tab's label. */
const TAB_LABEL: Record<Tab, string> = {
  lyrics: "song.tabLyrics",
  sheet: "sheet.song.tabSheet",
  chords: "song.tabChords",
  tab: "song.tabTab",
  audio: "song.tabAudio",
  images: "song.tabImages",
};

function EmptyState({ label, action, onPress }: { label: string; action: string; onPress?: () => void }) {
  return (
    <View style={{ gap: 12, alignItems: "flex-start" }}>
      <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.faint }}>{label}</Text>
      <Pressable onPress={onPress} style={styles.emptyAction}>
        <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.ink3 }}>+ {action}</Text>
      </Pressable>
    </View>
  );
}

/**
 * Plays one recording. Mounted with `key={asset.id}`, so picking another one
 * releases this player (stopping its sound) and starts a fresh one.
 */
function BottomPlayer({
  asset,
  autoPlayRef,
  toggleRef,
  onPlayingChange,
}: {
  asset: MediaAsset;
  /** Id of a recording just tapped in the list: it plays as soon as it mounts. */
  autoPlayRef: RefObject<string | null>;
  /** Filled with this player's play/pause, for the list's rows. */
  toggleRef: RefObject<(() => void) | null>;
  onPlayingChange: (playing: boolean) => void;
}) {
  const { t } = useTranslation();
  const playback = useAudioPlayback(asset.uri, asset.durationSec);
  const { isPlaying, toggle } = playback;

  useEffect(() => {
    toggleRef.current = () => void toggle();
    if (autoPlayRef.current === asset.id) {
      autoPlayRef.current = null;
      void toggle();
    }
  });

  useEffect(() => {
    onPlayingChange(isPlaying);
    return () => onPlayingChange(false);
  }, [isPlaying, onPlayingChange]);

  return (
    <View style={styles.player}>
      <Text style={styles.playerName} numberOfLines={1}>
        {asset.label}
      </Text>
      <View style={styles.playerRow}>
      <PlayButton isPlaying={playback.isPlaying} onPress={() => void playback.toggle()} />
      <View style={{ flex: 1 }}>
        <Waveform samples={waveformSamples(asset.id, 12)} progress={playback.progress} height={26} onSeek={(ratio) => void playback.seek(ratio)} />
      </View>
      <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.meta2 }}>
        {playback.error ? t("song.playbackError") : playback.elapsed > 0 ? formatTime(playback.elapsed) : (formatDuration(playback.duration) ?? "—")}
      </Text>
      </View>
    </View>
  );
}

export default function SongDetailScreen() {
  const { t } = useTranslation();
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const realm = useRealm();
  const [activeTab, setActiveTab] = useState<Tab>("sheet");
  // The header under the title: its height, and how far the tab's scroll has pushed it up.
  const [headH, setHeadH] = useState(0);
  const headShift = useSharedValue(0);
  const headStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -headShift.value }] }));
  const mediaCollapse = useCollapseWith(headShift, headH);
  // A new tab starts with the header shown.
  useEffect(() => {
    headShift.value = 0;
  }, [activeTab, headShift]);
  const [paper, setPaper] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [albumOpen, setAlbumOpen] = useState(false);
  // The recording loaded in the bottom player (the first one until another is tapped).
  const [audioId, setAudioId] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const autoPlayRef = useRef<string | null>(null);
  const togglePlayerRef = useRef<(() => void) | null>(null);

  const song = useObject(Song, id);
  const { text } = useSheetText(id);
  const { sheetPart } = useSongParts(id);
  const media = useQuery({ type: MediaAsset, query: (c) => c.filtered("songId == $0 SORT(createdAt ASC)", id) }, [id]);
  const audioImport = useAudioImport(id);
  const imageImport = useImageImport({ songId: id });

  if (!song || song.deletedAt != null) {
    return (
      <SafeAreaView style={styles.screen} edges={[]}>
        <BackButton style={{ marginLeft: 12, marginTop: 8 }} />
        <Text style={styles.loadingText}>{t("song.notFound")}</Text>
      </SafeAreaView>
    );
  }

  const audios = media.filter((m) => m.type === "audio");
  const currentAudio = audios.find((a) => a.id === audioId) ?? audios[0];
  const images = media.filter((m) => m.type === "image");
  const tabs: Tab[] = song.isSingle ? ["lyrics", "sheet", "chords", "tab", "audio", "images"] : ["lyrics", "sheet", "chords", "tab", "audio"];
  const tab = tabs.includes(activeTab) ? activeTab : "sheet";
  const tuning = TUNINGS.find((x) => x.id === (sheetPart?.tuningId ?? "standard"));
  const capo = sheetPart?.capo ?? 0;
  const tuningName = t(`chordTools.tuning.${tuning?.id ?? "standard"}`);

  /** Tapping a recording plays it; tapping the one already loaded plays or pauses it. */
  function tapAudio(assetId: string) {
    if (assetId === currentAudio?.id) {
      togglePlayerRef.current?.();
      return;
    }
    autoPlayRef.current = assetId;
    setAudioId(assetId);
  }

  function confirmDeleteSong() {
    if (!song) return;
    const songId = song.id;
    Alert.alert(t("song.deleteSongTitle"), t("song.deleteSongMessage", { title: song.title }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => {
          trashSong(realm, songId);
          router.back();
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.screen} edges={["bottom"]}>
      {/* title row */}
      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <BackButton style={{ marginRight: -6 }} />
          <Text style={styles.title} numberOfLines={1}>
            {song.title}
          </Text>
          <StatusPill status={song.status} label={songStatusLabel(song.status, t)} />
          <AppDropDown
            anchorSide="right"
            data={[
              { label: t("sheet.song.menuEditSong"), icon: <Ionicons name="pencil" size={16} color={colors.ink3} />, onPress: () => setEditOpen(true) },
              { label: t("song.addToAlbum"), icon: <Ionicons name="albums-outline" size={16} color={colors.ink3} />, onPress: () => setAlbumOpen(true) },
              { label: t("sheet.song.menuEditAsText"), icon: <Ionicons name="document-text-outline" size={16} color={colors.ink3} />, onPress: () => router.push(`/song/${song.id}/edit`) },
              { label: t("song.menuDeleteSong"), icon: <Ionicons name="trash-outline" size={16} color={colors.highlight} />, textColor: colors.highlight, onPress: confirmDeleteSong },
            ]}
          >
            <View hitSlop={10} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="ellipsis-vertical" size={19} color={colors.ink2} />
            </View>
          </AppDropDown>
        </View>
      </View>

      <View style={{ flex: 1, overflow: "hidden" }}>
      <CollapseContext.Provider value={{ shift: headShift, top: headH }}>

      {tab === "lyrics" && <LyricsView songId={song.id} text={text} onWrite={() => router.push(`/song/${song.id}/edit`)} />}

      {tab === "sheet" && (
        <View style={{ flex: 1 }}>
          {paper ? (
            <View style={{ flex: 1, paddingTop: headH }}>
            <PaperView song={song} text={text} tuningLabel={[tuningName, capo ? t("sheet.song.capo", { n: capo }) : ""].filter(Boolean).join(" · ")} />
            </View>
          ) : (
            <SheetView songId={song.id} text={text} sheetPart={sheetPart} bpm={song.bpm} onEditAsText={() => router.push(`/song/${song.id}/edit`)} />
          )}
        </View>
      )}

      {tab === "chords" && <ChordsPanel songId={song.id} sheetText={text} />}
      {tab === "tab" && <TabsPanel songId={song.id} />}

      {(tab === "audio" || tab === "images") && (
        <Animated.ScrollView style={{ flex: 1 }} onScroll={mediaCollapse.onScroll} scrollEventThrottle={16} contentContainerStyle={{ padding: 24, paddingTop: 24 + headH, paddingBottom: 12 }}>
          {tab === "audio" && (
            <View style={{ gap: 14 }}>
              {audios.length > 0 ? (
                <View style={{ gap: 8 }}>
                  {audios.map((asset) => {
                    const current = asset.id === currentAudio?.id;
                    const playing = current && audioPlaying;
                    return (
                    <Pressable
                      key={asset.id}
                      onPress={() => tapAudio(asset.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${playing ? t("app.player.pause") : t("app.player.play")} ${asset.label}`}
                      accessibilityState={{ selected: current }}
                      style={[styles.audioRow, current && styles.audioRowCurrent]}
                    >
                      <View style={[styles.audioThumb, current && styles.audioThumbCurrent]}>
                        <Ionicons name={playing ? "pause" : "play"} size={17} color={current ? colors.onAccent : colors.ink3} style={playing ? undefined : { marginLeft: 2 }} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.ink2 }} numberOfLines={1}>
                          {asset.label}
                        </Text>
                        <Text style={styles.assetMeta}>{formatDuration(asset.durationSec) ?? "—"}</Text>
                      </View>
                      <Pressable
                        hitSlop={8}
                        onPress={() =>
                          Alert.alert(asset.label, t("sheet.song.deleteAudio"), [
                            { text: t("common.cancel"), style: "cancel" },
                            { text: t("common.delete"), style: "destructive", onPress: () => deleteFile(deleteMediaAsset(realm, asset.id)) },
                          ])
                        }
                      >
                        <Ionicons name="trash-outline" size={16} color={colors.faint2} />
                      </Pressable>
                    </Pressable>
                    );
                  })}
                </View>
              ) : (
                <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.faint }}>{t("song.emptyAudio")}</Text>
              )}
              <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
                <Pressable style={styles.audioAction} onPress={() => router.push(`/capture?songId=${song.id}`)}>
                  <Ionicons name="mic-outline" size={15} color={colors.ink3} />
                  <Text style={styles.audioActionText}>{t("song.recordIdea")}</Text>
                </Pressable>
                <Pressable style={[styles.audioAction, audioImport.isImporting && { opacity: 0.6 }]} onPress={() => void audioImport.pickAndImport()} disabled={audioImport.isImporting}>
                  <Ionicons name="download-outline" size={15} color={colors.ink3} />
                  <Text style={styles.audioActionText}>{audioImport.isImporting ? t("song.importing") : t("song.importAudio")}</Text>
                </Pressable>
              </View>
              {audioImport.error && <Text style={styles.errorText}>{audioImport.error}</Text>}
            </View>
          )}

          {tab === "images" && (
            <View style={{ gap: 14 }}>
              {images.length > 0 && (
                <View style={styles.imageGrid}>
                  {images.map((asset) => (
                    <Pressable
                      key={asset.id}
                      onLongPress={() =>
                        Alert.alert(t("sheet.song.image"), undefined, [
                          { text: t("common.cancel"), style: "cancel" },
                          { text: t("sheet.song.useAsCover"), onPress: () => realm.write(() => (song.coverMediaId = asset.id)) },
                          { text: t("common.delete"), style: "destructive", onPress: () => deleteFile(deleteMediaAsset(realm, asset.id)) },
                        ])
                      }
                      style={styles.imageCell}
                    >
                      <Image source={{ uri: asset.uri }} style={styles.image} contentFit="cover" />
                    </Pressable>
                  ))}
                </View>
              )}
              {images.length === 0 ? (
                <EmptyState label={t("song.emptyImages")} action={t("song.addImage")} onPress={() => void imageImport.pickAndImport()} />
              ) : (
                <Pressable style={[styles.audioAction, imageImport.isImporting && { opacity: 0.6 }]} onPress={() => void imageImport.pickAndImport()} disabled={imageImport.isImporting}>
                  <Ionicons name="image-outline" size={15} color={colors.ink3} />
                  <Text style={styles.audioActionText}>{imageImport.isImporting ? t("song.importing") : t("song.addImage")}</Text>
                </Pressable>
              )}
              {imageImport.error && <Text style={styles.errorText}>{imageImport.error}</Text>}
            </View>
          )}
        </Animated.ScrollView>
      )}
      </CollapseContext.Provider>

      {/* everything under the title slides away with the scroll and comes back on scroll up */}
      <Animated.View
        onLayout={(e) => setHeadH(e.nativeEvent.layout.height)}
        style={[{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 5, backgroundColor: colors.bg, paddingHorizontal: 0 }, headStyle]}
      >
        <View style={{ flexDirection: "row", gap: 6, paddingHorizontal: 20, paddingBottom: 6, flexWrap: "wrap" }}>
          {song.key && <MetaChip>{t("song.keyChip", { key: song.key })}</MetaChip>}
          {song.bpm != null && <MetaChip>{t("song.bpmChip", { bpm: song.bpm })}</MetaChip>}
          {capo > 0 && <MetaChip>{t("sheet.song.capo", { n: capo })}</MetaChip>}
          {tuning && tuning.id !== "standard" && <MetaChip>{tuningName}</MetaChip>}
        </View>
      {/* tabs, spread across the width; they scroll sideways when they don't fit */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.tabRow}>
        {tabs.map((key) => {
          const active = key === tab;
          return (
            <Pressable key={key} onPress={() => setActiveTab(key)} accessibilityRole="tab" accessibilityState={{ selected: active }} style={[styles.tab, active && styles.tabActive]}>
              <Text style={{ fontSize: 15, fontFamily: active ? fonts.uiSemiBold : fonts.ui, color: active ? colors.ink : colors.meta }}>{t(TAB_LABEL[key])}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
        {tab === "sheet" && (
          <View style={{ flexDirection: "row", paddingHorizontal: 16, paddingTop: 8 }}>
            <View accessibilityRole="radiogroup" style={{ flexDirection: "row", padding: 3, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong }}>
              {[
                { id: false, label: t("sheet.song.screen") },
                { id: true, label: t("sheet.song.paper") },
              ].map((o) => (
                <Pressable key={String(o.id)} onPress={() => setPaper(o.id)} accessibilityRole="radio" accessibilityState={{ checked: paper === o.id }} style={{ height: 30, paddingHorizontal: 14, borderRadius: 7, justifyContent: "center", backgroundColor: paper === o.id ? colors.surfaceActive : "transparent" }}>
                  <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 12, color: paper === o.id ? colors.ink : colors.meta }}>{o.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </Animated.View>
      </View>

      {tab === "audio" && currentAudio && (
        <BottomPlayer key={currentAudio.id} asset={currentAudio} autoPlayRef={autoPlayRef} toggleRef={togglePlayerRef} onPlayingChange={setAudioPlaying} />
      )}

      <AddToAlbumModal songId={song.id} visible={albumOpen} onClose={() => setAlbumOpen(false)} />
      <SongEditModal song={song} visible={editOpen} onClose={() => setEditOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  loadingText: { fontFamily: fonts.mono, color: colors.meta, padding: 24 },
  title: { flex: 1, fontFamily: fonts.uiSemiBold, fontSize: 24, color: colors.ink, letterSpacing: -0.4 },
  tabRow: {
    flexGrow: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 18,
    paddingHorizontal: 22,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tab: { paddingTop: 6, paddingBottom: 10 },
  tabActive: { borderBottomWidth: 2, borderBottomColor: colors.accent, marginBottom: -1 },
  emptyAction: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 9,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  audioRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    padding: 13,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderAlt,
    borderRadius: 14,
  },
  audioRowCurrent: { borderColor: colors.accent },
  audioThumb: { width: 42, height: 42, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.borderAlt },
  audioThumbCurrent: { backgroundColor: colors.accent, borderColor: colors.accent },
  assetMeta: { fontFamily: fonts.mono, fontSize: 11, color: colors.meta2, marginTop: 2 },
  audioAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    alignSelf: "flex-start",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 9,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  audioActionText: { fontFamily: fonts.mono, fontSize: 12, color: colors.ink3 },
  errorText: { fontFamily: fonts.mono, fontSize: 12, color: colors.accentSoft },
  imageGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  imageCell: { width: "31%", aspectRatio: 1, borderRadius: 10, overflow: "hidden", backgroundColor: colors.surfaceAlt },
  image: { width: "100%", height: "100%" },
  player: {
    marginHorizontal: 16,
    marginBottom: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 18,
    gap: 8,
  },
  playerName: { fontFamily: fonts.mono, fontSize: 11, color: colors.meta2 },
  playerRow: { flexDirection: "row", alignItems: "center", gap: 13 },
});
