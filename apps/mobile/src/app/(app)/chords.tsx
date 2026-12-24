/**
 * The chord library: ~200 built-in chords (open shapes plus E- and A-shape
 * barre chords in every key) and the user's own. Browse by root note or
 * search; hold a chord to hide a built-in one or delete one of yours.
 */
import { BackButton } from "@/components/ui/back-button";
import { ChordMini } from "@/components/music/chord-mini";
import { deleteCustomChord, toggleHiddenChord, useRealm } from "@/db";
import { type LibraryChord, useChordLibrary } from "@/hooks/useChordLibrary";
import { parseChord } from "@/music/chords";
import { searchChords } from "@/music/library";
import { NOTE_COMMON } from "@/music/notes";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function ChordLibraryScreen() {
  const { t } = useTranslation();
  const realm = useRealm();
  const lib = useChordLibrary();
  const [query, setQuery] = useState("");
  const [root, setRoot] = useState<number | null>(9);
  const [showHidden, setShowHidden] = useState(false);

  const list = useMemo(() => {
    if (showHidden) return [];
    if (query.trim()) return searchChords(query, lib.all) as LibraryChord[];
    if (root == null) return lib.all;
    return lib.all.filter((c) => parseChord(c.name)?.root === root);
  }, [query, root, lib.all, showHidden]);

  function actions(chord: LibraryChord) {
    if (chord.customId) {
      Alert.alert(chord.name, t("chordTools.library.deleteMineTitle"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("chordTools.library.delete"), style: "destructive", onPress: () => deleteCustomChord(realm, chord.customId!) },
      ]);
    } else {
      Alert.alert(chord.name, t("chordTools.library.hideHint"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("chordTools.library.hide"), onPress: () => toggleHiddenChord(realm, chord.name) },
      ]);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["bottom"]}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <BackButton />
          <Text style={{ flex: 1, fontFamily: fonts.uiSemiBold, fontSize: 20, color: colors.ink }}>{t("chordTools.library.title")}</Text>
          <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.meta }}>
            {t("chordTools.library.counts", { builtIn: lib.builtIn.length, mine: lib.mine.length })}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 42, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong }}>
          <Ionicons name="search" size={16} color={colors.meta} />
          <TextInput value={query} onChangeText={setQuery} placeholder={t("chordTools.library.search")} placeholderTextColor={colors.faint} autoCorrect={false} selectionColor={colors.accent} style={{ flex: 1, color: colors.ink, fontFamily: fonts.ui, fontSize: 14 }} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4 }}>
          {NOTE_COMMON.map((n, i) => {
            const on = root === i && !query && !showHidden;
            return (
              <Pressable key={n} onPress={() => (setRoot(i), setQuery(""), setShowHidden(false))} accessibilityRole="radio" accessibilityState={{ checked: on }} style={{ width: 38, height: 34, borderRadius: 8, borderWidth: 1, borderColor: on ? colors.accent : colors.borderStrong, backgroundColor: on ? colors.surfaceActive : colors.surface, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 12, color: on ? colors.ink : colors.ink3 }}>{n}</Text>
              </Pressable>
            );
          })}
          {lib.hidden.size > 0 && (
            <Pressable onPress={() => setShowHidden((v) => !v)} style={{ height: 34, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: showHidden ? colors.accent : colors.borderStrong, justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.ink3 }}>{t("chordTools.library.hidden", { count: lib.hidden.size })}</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {showHidden &&
          [...lib.hidden].map((name) => (
            <Pressable key={name} onPress={() => toggleHiddenChord(realm, name)} style={[card, { justifyContent: "center", alignItems: "center" }]}>
              <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 13, color: colors.ink }}>{name}</Text>
              <Text style={{ fontFamily: fonts.ui, fontSize: 10, color: colors.accentSoft, marginTop: 4 }}>{t("chordTools.library.showAgain")}</Text>
            </Pressable>
          ))}
        {list.map((c, i) => (
          <Pressable key={`${c.name}-${c.frets.join(",")}-${i}`} onPress={() => router.push({ pathname: "/chord", params: { name: c.name } })} onLongPress={() => actions(c)} style={[card, { borderColor: c.customId ? "#4a3b22" : colors.border }]}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
              <Text style={{ flex: 1, fontFamily: fonts.monoSemiBold, fontSize: 13, color: colors.ink }} numberOfLines={1}>{c.name}</Text>
              <Text style={{ fontFamily: fonts.ui, fontSize: 9, color: c.customId ? "#f2c06c" : colors.accentSoft }}>{c.customId ? t("chordTools.library.mine") : c.barre ? t("chordTools.library.barre") : ""}</Text>
            </View>
            <ChordMini shape={c} fretWidth={10} stringGap={6} dot={7} />
          </Pressable>
        ))}
        {!showHidden && list.length === 0 && <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.meta }}>{t("chordTools.library.empty")}</Text>}
      </ScrollView>

      <Pressable onPress={() => router.push("/chord-finder")} style={{ position: "absolute", right: 18, bottom: 30, height: 52, paddingHorizontal: 18, borderRadius: 26, backgroundColor: colors.accent, justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 12, elevation: 8 }}>
        <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>{t("chordTools.library.newChord")}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const card = { width: "31.5%" as const, height: 84, padding: 8, gap: 6, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1 };
