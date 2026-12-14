/**
 * Builds a line of chords only (e.g. an intro): tap chords in the order they
 * are played, or type them ("Am F C G"); hold one to hear it.
 */
import AppModal from "@/components/ui/modal";
import { Press } from "@/components/ui/press";
import { useChordLibrary } from "@/hooks/useChordLibrary";
import { playChords } from "@/media/preview-sound";
import { parseChord } from "@/music/chords";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, TextInput, View } from "react-native";
import { CHORD_COLOR } from "./sheet-theme";

export function ChordLineBuilder({
  visible,
  title,
  songChords,
  instrument,
  onAdd,
  onClose,
}: {
  visible: boolean;
  title: string;
  /** Chords already in the song, offered first. */
  songChords: string[];
  instrument: string;
  onAdd: (chords: string[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const lib = useChordLibrary();
  const [chosen, setChosen] = useState<string[]>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (visible) {
      setChosen([]);
      setQuery("");
    }
  }, [visible]);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const seen = new Set<string>();
    const out: string[] = [];
    for (const name of [...songChords, ...lib.all.map((c) => c.name)]) {
      if (seen.has(name) || (q && !name.toLowerCase().startsWith(q))) continue;
      seen.add(name);
      out.push(name);
      if (out.length >= 24) break;
    }
    return out;
  }, [query, songChords, lib.all]);

  /** "Am F C G" (spaces, commas, bars or dashes) → the chord names that parse. */
  function addTyped() {
    const names = query.split(/[\s,|;-]+/).filter((tok) => tok && parseChord(tok));
    if (names.length) setChosen((c) => [...c, ...names]);
    setQuery("");
  }

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={title}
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
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>{t("sheet.chordLine.add")}</Text>
          </Press>
        </View>
      }
    >
      <View style={{ gap: 12 }}>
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
        <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.meta }}>{t("sheet.chordLine.hint")}</Text>
        <View style={{ height: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.accent, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8 }}>
          <Text style={{ fontFamily: fonts.mono, color: colors.meta }}>♪</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={addTyped}
            submitBehavior="submit"
            returnKeyType="done"
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={t("sheet.chordLine.placeholder")}
            placeholderTextColor={colors.faint}
            selectionColor={colors.accent}
            style={{ flex: 1, color: colors.ink, fontFamily: fonts.mono, fontSize: 15 }}
          />
          {query.trim().includes(" ") && (
            <Press onPress={addTyped} hitSlop={8} accessibilityLabel={t("sheet.chordLine.addTyped")}>
              <Ionicons name="add-circle" size={22} color={colors.accentSoft} />
            </Press>
          )}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {options.map((name) => (
            <Press
              key={name}
              onPress={() => setChosen((c) => [...c, name])}
              onLongPress={() => void playChords([name], instrument)}
              style={{ width: "23%", height: 46, borderRadius: 10, borderWidth: 1, borderColor: colors.borderDrag, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" }}
            >
              <Text style={{ fontFamily: fonts.mono, fontSize: 14, color: CHORD_COLOR }}>{name}</Text>
            </Press>
          ))}
        </View>
      </View>
    </AppModal>
  );
}
