/**
 * The song's lyrics alone ("Letra"): only the words of the sheet, one paragraph per block — no
 * chords, section names or colours. One floating button opens the lyrics-only editor; the chords
 * and sections stay in the sheet underneath.
 */
import { parseSheet, plainLines } from "@/music/markup";
import { colors, fonts } from "@/theme";
import { popIn } from "@/theme/motion";
import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Press } from "@/components/ui/press";
import Animated from "react-native-reanimated";

const BUTTON_HEIGHT = 48;
const BUTTON_MARGIN = 16;

/** Lyric lines grouped into blocks (blank lines in plainLines separate them). */
function lyricBlocks(text: string): string[][] {
  const blocks: string[][] = [[]];
  for (const line of plainLines(parseSheet(text))) {
    if (line.kind === "blank") blocks.push([]);
    else blocks[blocks.length - 1].push(line.text);
  }
  return blocks.filter((b) => b.length > 0);
}

export function LyricsView({ text, onEdit, onWrite }: { text: string; onEdit: () => void; onWrite: () => void }) {
  const { t } = useTranslation();
  const blocks = useMemo(() => lyricBlocks(text), [text]);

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
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
        {blocks.length > 0 ? (
          blocks.map((lines, i) => (
            <Text key={i} selectable style={styles.block}>
              {lines.join("\n")}
            </Text>
          ))
        ) : (
          // Chords and sections but no words yet.
          <Text style={styles.emptyText}>{t("sheet.view.emptyLyrics")}</Text>
        )}
      </ScrollView>

      <Animated.View entering={popIn} style={styles.buttonWrap}>
        <Press onPress={onEdit} accessibilityRole="button" style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}>
          <Ionicons name="pencil" size={16} color={colors.accentSoft} />
          <Text style={styles.buttonText}>{t("song.menuEditLyrics")}</Text>
        </Press>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 22,
    paddingTop: 24,
    // keeps the last lines clear of the floating button
    paddingBottom: BUTTON_HEIGHT + BUTTON_MARGIN * 2 + 8,
    gap: 22,
  },
  block: { fontFamily: fonts.ui, fontSize: 17, lineHeight: 28, color: colors.lyric },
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
