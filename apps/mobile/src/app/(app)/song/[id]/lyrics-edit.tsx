/**
 * Lyrics-only editor: the song's words as plain text. On save the new words are merged back into
 * the sheet (music/lyrics-merge.ts), so sections, progressions and chords stay where they were.
 */
import { saveSheet, Song, useObject, useRealm } from "@/db";
import { useSheetText } from "@/hooks/useSongParts";
import { mergePlainLyrics } from "@/music/lyrics-merge";
import { parseSheet, plainText, serializeSheet } from "@/music/markup";
import { colors, fonts } from "@/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";

export default function LyricsEditScreen() {
  const { t } = useTranslation();
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const song = useObject(Song, id);
  const { text } = useSheetText(id);

  if (!song || song.deletedAt != null) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.loadingText}>{t("song.notFound")}</Text>
      </SafeAreaView>
    );
  }

  return <Editor songId={song.id} songTitle={song.title} sheetText={text} />;
}

function Editor({ songId, songTitle, sheetText }: { songId: string; songTitle: string; sheetText: string }) {
  const { t } = useTranslation();
  const realm = useRealm();
  // The words as they were when the editor opened; the sheet itself is re-read on save.
  const [initial] = useState(() => plainText(parseSheet(sheetText)));
  const [value, setValue] = useState(initial);
  const [saveError, setSaveError] = useState(false);
  const changed = value !== initial;

  function save() {
    if (!changed) {
      router.back();
      return;
    }
    try {
      const sheet = parseSheet(sheetText);
      const merged = mergePlainLyrics(sheet, value);
      // Same sheet back = nothing to write (e.g. only spaces changed).
      if (merged !== sheet) saveSheet(realm, songId, serializeSheet(merged));
      router.back();
    } catch {
      setSaveError(true);
    }
  }

  function cancel() {
    if (!changed) {
      router.back();
      return;
    }
    Alert.alert(t("lyricsTab.discardTitle"), t("lyricsTab.discardMessage"), [
      { text: t("lyricsTab.keepEditing"), style: "cancel" },
      { text: t("lyricsTab.discard"), style: "destructive", onPress: () => router.back() },
    ]);
  }

  return (
    <SafeAreaView style={styles.screen} edges={["bottom"]}>
      {/* The editor fills the screen and shrinks above the keyboard, so the caret stays visible. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={styles.topBar}>
          <Pressable onPress={cancel} hitSlop={10} accessibilityRole="button">
            <Text style={styles.cancel}>{t("common.cancel")}</Text>
          </Pressable>
          <View style={styles.editingRow}>
            <View style={styles.editingDot} />
            <Text style={styles.editingText}>{saveError ? t("lyrics.saveError") : t("lyricsTab.editing")}</Text>
          </View>
          <Pressable onPress={save} hitSlop={10} accessibilityRole="button">
            <Text style={styles.save}>{t("common.save")}</Text>
          </Pressable>
        </View>

        <Text style={styles.title} numberOfLines={2}>
          {songTitle}
        </Text>

        <TextInput
          multiline
          value={value}
          onChangeText={setValue}
          placeholder={t("lyricsTab.placeholder")}
          placeholderTextColor={colors.faint}
          selectionColor={colors.accent}
          autoCapitalize="sentences"
          textAlignVertical="top"
          style={styles.editor}
        />

        <Text style={styles.hint}>{t("lyricsTab.hint")}</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  loadingText: { fontFamily: fonts.mono, color: colors.meta, padding: 24 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 22,
    paddingVertical: 10,
  },
  cancel: { fontFamily: fonts.ui, fontSize: 15, color: colors.ink2 },
  save: { fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.accent },
  editingRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  editingDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.amber },
  editingText: { fontFamily: fonts.mono, fontSize: 12, color: colors.amber },
  title: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 21,
    color: colors.ink,
    letterSpacing: -0.3,
    paddingHorizontal: 22,
    paddingTop: 4,
    paddingBottom: 12,
  },
  editor: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 16,
    fontFamily: fonts.ui,
    fontSize: 17,
    lineHeight: 28,
    color: colors.lyric,
  },
  hint: {
    fontFamily: fonts.mono,
    fontSize: 11,
    lineHeight: 16,
    color: colors.meta2,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
