/**
 * Builds a line of chords only (e.g. an intro) with the same picker as a chord
 * over a word: the song's chords first, "all chords" for the rest. Tap chords
 * in the order they are played, or type them ("Am F C G"); hold one to see it.
 */
import { ChordPicker } from "@/components/music/chord-picker";
import { Press } from "@/components/ui/press";
import type { LibraryChord } from "@/hooks/useChordLibrary";
import { parseChord } from "@/music/chords";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { CHORD_COLOR } from "./sheet-theme";

export function ChordLineBuilder({
  visible,
  title,
  songChords,
  capo,
  shapeFor,
  onAdd,
  onClose,
}: {
  visible: boolean;
  title: string;
  /** Chords already in the song, offered first. */
  songChords: string[];
  capo?: number;
  shapeFor?: (name: string) => LibraryChord | null;
  onAdd: (chords: string[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<string[]>([]);

  useEffect(() => {
    if (visible) setChosen([]);
  }, [visible]);

  /** "Am F C G" (spaces, commas, bars or dashes) → the chord names that parse. */
  function addTyped(query: string) {
    const names = query.split(/[\s,|;-]+/).filter((tok) => tok && parseChord(tok));
    if (names.length) setChosen((c) => [...c, ...names]);
    return names.length > 0;
  }

  return (
    <ChordPicker
      visible={visible}
      title={title}
      songChords={songChords}
      capo={capo}
      shapeFor={shapeFor}
      hint={t("sheet.chordLine.hint")}
      filterPlaceholder={t("sheet.chordLine.placeholder")}
      onSubmitQuery={addTyped}
      onPick={(name) => setChosen((c) => [...c, name])}
      onClose={onClose}
      top={
        <View style={{ minHeight: 52, padding: 8, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDrag, flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          {chosen.length === 0 && <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.faint, paddingHorizontal: 4 }}>{t("sheet.chordLine.empty")}</Text>}
          {chosen.map((c, i) => (
            <Press
              key={`${c}${i}`}
              onPress={() => setChosen((list) => list.filter((_, j) => j !== i))}
              accessibilityLabel={t("sheet.chordLine.removeA11y", { chord: c })}
              style={{ height: 36, paddingLeft: 12, paddingRight: 8, borderRadius: 9, borderWidth: 1, borderColor: CHORD_COLOR, backgroundColor: "#1f242a", flexDirection: "row", alignItems: "center", gap: 6 }}
            >
              <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 14, color: CHORD_COLOR }}>{c}</Text>
              <Ionicons name="close" size={12} color={colors.faint} />
            </Press>
          ))}
        </View>
      }
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Press onPress={onClose} style={{ flex: 1, height: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 15, color: colors.ink3 }}>{t("common.cancel")}</Text>
          </Press>
          <Press
            onPress={() => onAdd(chosen)}
            disabled={!chosen.length}
            style={{ flex: 1.4, height: 48, borderRadius: 12, backgroundColor: colors.accent, opacity: chosen.length ? 1 : 0.4, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>
              {t("sheet.chordLine.add")}{chosen.length ? ` (${chosen.length})` : ""}
            </Text>
          </Press>
        </View>
      }
    />
  );
}
