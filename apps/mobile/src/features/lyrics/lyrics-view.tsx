/**
 * The song's lyrics alone ("Letra"): only the words of the sheet — no chords, section names or
 * colours. "Editar letra" turns the same view into an editor in place (same scroll position);
 * on save the words are merged back into the sheet (music/lyrics-merge.ts), so sections and
 * chords stay where they were.
 *
 * Keyboard: no per-frame resizing (that made long lyrics drop frames). When the keyboard is up
 * the view makes room for it once, and scrolls the caret into view by measuring the text up to
 * the caret with an invisible copy of the editor's text.
 */
import { saveSheet, useRealm } from "@/db";
import { Press } from "@/components/ui/press";
import { mergePlainLyrics } from "@/music/lyrics-merge";
import { parseSheet, plainText, serializeSheet } from "@/music/markup";
import { colors, fonts } from "@/theme";
import { popIn } from "@/theme/motion";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Keyboard, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";
import { useCollapse } from "@/features/song/collapse";

const BUTTON_HEIGHT = 48;
const BUTTON_MARGIN = 16;
const PAD_X = 22;
const PAD_TOP = 24;
/** Room kept between the caret and the keyboard. */
const CARET_MARGIN = 72;

export function LyricsView({ songId, text, onWrite }: { songId: string; text: string; onWrite: () => void }) {
  const { t } = useTranslation();
  const realm = useRealm();
  const words = useMemo(() => plainText(parseSheet(text)), [text]);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(words);
  const [kb, setKb] = useState(0);
  const [caret, setCaret] = useState(0);
  const scrollRef = useRef<Animated.ScrollView>(null);
  const collapse = useCollapse();
  const inputRef = useRef<TextInput>(null);
  const scrollY = useRef(0);
  const viewH = useRef(0);

  // Follow the sheet while not editing.
  useEffect(() => {
    if (!editing) setValue(words);
  }, [words, editing]);

  // Keyboard height, applied once per show/hide (no per-frame layout).
  useEffect(() => {
    if (!editing) return;
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (e) => setKb(e.endCoordinates.height));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [editing]);

  // Bring the caret into view: measured by the invisible copy below (its height = caret bottom).
  const caretBottom = useRef(0);
  function revealCaret() {
    const y = PAD_TOP + collapse.paddingTop + caretBottom.current;
    const visible = viewH.current - kb;
    if (visible <= 0) return;
    if (y + CARET_MARGIN > scrollY.current + visible) scrollRef.current?.scrollTo({ y: y + CARET_MARGIN - visible, animated: false });
    else if (y - 40 < scrollY.current) scrollRef.current?.scrollTo({ y: Math.max(0, y - 80), animated: false });
  }
  useEffect(() => {
    if (editing && kb > 0) requestAnimationFrame(revealCaret);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kb]);

  function startEditing() {
    // The song header steps aside while editing; the edit bar takes its place.
    collapse.shift.value = collapse.max;
    setValue(words);
    setEditing(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function finish() {
    collapse.shift.value = 0;
    Keyboard.dismiss();
    setEditing(false);
    setKb(0);
  }

  function save() {
    if (value !== words) {
      const sheet = parseSheet(text);
      const merged = mergePlainLyrics(sheet, value);
      if (merged !== sheet) saveSheet(realm, songId, serializeSheet(merged));
    }
    finish();
  }

  function cancel() {
    if (value === words) return finish();
    Alert.alert(t("lyricsTab.discardTitle"), t("lyricsTab.discardMessage"), [
      { text: t("lyricsTab.keepEditing"), style: "cancel" },
      { text: t("lyricsTab.discard"), style: "destructive", onPress: () => (setValue(words), finish()) },
    ]);
  }

  // Nothing written yet: same empty state as the Sheet, into the full text editor.
  if (!text.trim()) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>{t("sheet.view.emptyLyrics")}</Text>
        <Press onPress={onWrite} style={styles.emptyAction}>
          <Text style={styles.emptyActionText}>+ {t("sheet.view.writeLyrics")}</Text>
        </Press>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {editing && (
        <View style={[styles.editBar, { position: "absolute", top: 0, left: 0, right: 0, zIndex: 6, backgroundColor: colors.bg }]}>
          <Press onPress={cancel} hitSlop={10} accessibilityRole="button">
            <Text style={styles.cancel}>{t("common.cancel")}</Text>
          </Press>
          <View style={styles.editingRow}>
            <View style={styles.editingDot} />
            <Text style={styles.editingText}>{t("lyricsTab.editing")}</Text>
          </View>
          <Press onPress={save} hitSlop={10} accessibilityRole="button">
            <Text style={styles.save}>{t("common.save")}</Text>
          </Press>
        </View>
      )}
      <Animated.ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingTop: PAD_TOP + collapse.paddingTop, paddingBottom: editing ? kb + CARET_MARGIN : styles.content.paddingBottom }]}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        // While reading, the scroll pushes the song header away; while editing it only tracks the offset.
        onScroll={editing ? (e: { nativeEvent: { contentOffset: { y: number } } }) => (scrollY.current = e.nativeEvent.contentOffset.y) : collapse.onScroll}
        onLayout={(e) => (viewH.current = e.nativeEvent.layout.height)}
        // Text got shorter (discarded or saved edits): don't stay scrolled past the end.
        onContentSizeChange={(_w, h) => {
          const max = Math.max(0, h - viewH.current);
          if (scrollY.current > max) scrollRef.current?.scrollTo({ y: max, animated: false });
        }}
      >
        {/* One text for both modes, so switching to edit doesn't move anything. */}
        <TextInput
          ref={inputRef}
          multiline
          scrollEnabled={false}
          editable={editing}
          value={value}
          onChangeText={setValue}
          onSelectionChange={(e) => setCaret(e.nativeEvent.selection.end)}
          placeholder={t("lyricsTab.placeholder")}
          placeholderTextColor={colors.faint}
          selectionColor={colors.accent}
          autoCapitalize="sentences"
          textAlignVertical="top"
          style={styles.text}
        />
        {/* Invisible copy of the text up to the caret: its height is where the caret is. */}
        {editing && (
          <Text
            pointerEvents="none"
            style={[styles.text, styles.measure, { top: PAD_TOP + collapse.paddingTop }]}
            onLayout={(e) => {
              caretBottom.current = e.nativeEvent.layout.height;
              if (kb > 0) revealCaret();
            }}
          >
            {value.slice(0, caret) + "​"}
          </Text>
        )}
      </Animated.ScrollView>

      {!editing && (
        <Animated.View entering={popIn} style={styles.buttonWrap}>
          <Press onPress={startEditing} accessibilityRole="button" style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}>
            <Ionicons name="pencil" size={16} color={colors.accentSoft} />
            <Text style={styles.buttonText}>{t("song.menuEditLyrics")}</Text>
          </Press>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: PAD_X,
    paddingTop: PAD_TOP,
    // keeps the last lines clear of the floating button
    paddingBottom: BUTTON_HEIGHT + BUTTON_MARGIN * 2 + 8,
  },
  text: { fontFamily: fonts.ui, fontSize: 17, lineHeight: 28, color: colors.lyric, padding: 0, margin: 0 },
  measure: { position: "absolute", left: PAD_X, right: PAD_X, top: PAD_TOP, opacity: 0 },
  editBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: PAD_X,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cancel: { fontFamily: fonts.ui, fontSize: 15, color: colors.ink2 },
  save: { fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.accent },
  editingRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  editingDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.amber },
  editingText: { fontFamily: fonts.mono, fontSize: 12, color: colors.amber },
  buttonWrap: { position: "absolute", right: BUTTON_MARGIN, bottom: BUTTON_MARGIN },
  button: {
    height: BUTTON_HEIGHT,
    borderRadius: BUTTON_HEIGHT / 2,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surfaceActive,
  },
  buttonText: { fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.ink },
  empty: { padding: 24, gap: 12, alignItems: "flex-start" },
  emptyText: { fontFamily: fonts.mono, fontSize: 13, color: colors.meta },
  emptyAction: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.borderDashed,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  emptyActionText: { fontFamily: fonts.mono, fontSize: 12, color: colors.ink3 },
});
