/**
 * "Achar acorde": tap where your fingers are on the neck (X/O above the nut,
 * a Pestana tool for barres) and the app names the chord. Save it to the
 * song's part and/or to your chord library.
 */
import { BackButton } from "@/components/ui/back-button";
import { Fretboard } from "@/components/music/fretboard";
import { addChordToPart, createCustomChord, SongPart, useObject, useRealm } from "@/db";
import { useChordLibrary } from "@/hooks/useChordLibrary";
import { detectChord } from "@/music/detect";
import { fretsToString } from "@/music/library";
import { getTuning, spell, tuningStringNames } from "@/music/notes";
import { useRotateToggle } from "@/hooks/useRotate";
import { colors, fonts } from "@/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, Text, TextInput, useWindowDimensions, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";

export default function ChordFinderScreen() {
  const { t } = useTranslation();
  const { songId, part: partId = "" } = useLocalSearchParams<{ songId?: string; part?: string }>();
  const realm = useRealm();
  const lib = useChordLibrary();
  const part = useObject(SongPart, partId);
  const tuning = getTuning(part?.tuningId);
  const names = tuningStringNames(tuning);
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const rotate = useRotateToggle();

  const [frets, setFrets] = useState<number[]>([0, 0, 0, 0, 0, 0]);
  const [barre, setBarre] = useState<{ fret: number; from: number } | null>(null);
  const [barMode, setBarMode] = useState(false);
  const [start, setStart] = useState(1);
  const [name, setName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);
  const fretCount = landscape ? 12 : 5;

  const candidates = useMemo(() => detectChord(frets, barre, tuning.notes, 0), [frets, barre, tuning]);
  const best = candidates[0]?.name ?? "";
  useEffect(() => {
    if (!nameEdited) setName(best);
  }, [best, nameEdited]);

  const effective = frets.map((f, s) => (f !== -1 && barre && s >= barre.from && f < barre.fret ? barre.fret : f));
  const rootPc = candidates[0]?.root ?? -1;

  function tapCell(s: number, f: number) {
    if (barMode) {
      setBarre({ fret: f, from: s });
      setBarMode(false);
      return;
    }
    setFrets((cur) => cur.map((v, i) => (i === s ? (v === f ? 0 : f) : v)));
  }

  function save() {
    const finalName = name.trim() || best;
    if (!finalName) {
      Alert.alert(t("chordTools.finder.nameNeededTitle"), t("chordTools.finder.nameNeededBody"));
      return;
    }
    const known = lib.all.some((c) => c.name === finalName && fretsToString(c.frets) === fretsToString(effective));
    if (!known) createCustomChord(realm, { name: finalName, frets: effective, barre });
    if (part) addChordToPart(realm, part.id, finalName);
    router.back();
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["bottom"]}>
      {/* Keeps the name field (and the save button under it) above the keyboard. */}
      <KeyboardAwareScrollView bottomOffset={90} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 }}>
          <BackButton style={{ marginRight: -6 }} />
          <Text style={{ flex: 1, fontFamily: fonts.uiSemiBold, fontSize: 20, color: colors.ink }}>{t("chordTools.finder.title")}</Text>
          <SmallButton label={t("chordTools.finder.clear")} onPress={() => (setFrets([0, 0, 0, 0, 0, 0]), setBarre(null), setNameEdited(false))} />
          <SmallButton
            label={barre ? t("chordTools.finder.barreAt", { n: barre.fret }) : barMode ? t("chordTools.finder.barrePending") : t("chordTools.finder.barre")}
            active={!!barre || barMode}
            onPress={() => (barre ? setBarre(null) : setBarMode((v) => !v))}
          />
          <SmallButton label="⟲" onPress={rotate} />
        </View>
        {barMode && (
          <View style={{ marginHorizontal: 16, marginBottom: 8, padding: 10, borderRadius: 10, backgroundColor: "rgba(194,94,68,0.12)", borderWidth: 1, borderColor: colors.accentDeep }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: "#f0b9a6" }}>{t("chordTools.finder.barreHelp")}</Text>
          </View>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12 }}>
          <View style={{ flex: 1 }}>
            <Fretboard
              frets={frets}
              barre={barre}
              startFret={start}
              fretCount={fretCount}
              stringNames={names}
              rowHeight={landscape ? 36 : 48}
              onTapCell={tapCell}
              onTapOpen={(s) => setFrets((cur) => cur.map((v, i) => (i === s ? (v === -1 ? 0 : -1) : v)))}
              markAt={(s, f) => {
                const pc = (tuning.notes[s] + f) % 12;
                return { label: spell(pc), root: pc === rootPc };
              }}
            />
          </View>
        </View>
        {!landscape && (
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 8 }}>
            <SmallButton label={t("chordTools.finder.fretsPrev")} onPress={() => setStart((v) => Math.max(1, v - 1))} />
            <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.meta, alignSelf: "center" }}>
              {t("chordTools.finder.fretsRange", { from: start, to: start + fretCount - 1 })}
            </Text>
            <SmallButton label={t("chordTools.finder.fretsNext")} onPress={() => setStart((v) => Math.min(12, v + 1))} />
          </View>
        )}
        <View style={{ flexDirection: "row", gap: 14, paddingHorizontal: 18, paddingTop: 10 }}>
          <Legend color={colors.amber} label={t("chordTools.finder.legendRoot")} />
          <Legend color={colors.accentSoft} label={t("chordTools.finder.legendOthers")} />
          <Legend ring label={t("chordTools.finder.legendOpen")} />
        </View>
        <View style={{ margin: 16, marginBottom: 0, padding: 14, borderRadius: 14, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.borderStrong, gap: 4 }}>
          <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.meta, letterSpacing: 1 }}>{t("chordTools.finder.chordHeader")}</Text>
          <TextInput
            value={name}
            onChangeText={(v) => (setName(v), setNameEdited(true))}
            placeholder="?"
            placeholderTextColor={colors.faint}
            autoCapitalize="none"
            autoCorrect={false}
            selectionColor={colors.accent}
            style={{ fontFamily: fonts.uiBold, fontSize: 32, color: colors.ink, padding: 0 }}
          />
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.ink3 }}>
            {candidates.length > 1 ? t("chordTools.finder.also", { names: candidates.slice(1, 3).map((c) => c.name).join(", ") }) : candidates.length ? "" : t("chordTools.finder.unknown")}
          </Text>
          <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{t(`chordTools.tuning.${tuning.id}`)}{part ? t("chordTools.finder.partSuffix", { name: part.name }) : ""}</Text>
        </View>
        <Pressable onPress={save} style={{ margin: 16, height: 50, borderRadius: 12, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 16, color: colors.onAccent }}>
            {t(songId ? "chordTools.finder.saveSong" : "chordTools.finder.saveLibrary", { name: name || best || t("chordTools.finder.chordFallback") })}
          </Text>
        </Pressable>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

function SmallButton({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ height: 36, minWidth: 40, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: active ? colors.accent : colors.borderStrong, backgroundColor: active ? "rgba(194,94,68,0.16)" : colors.surface, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: active ? "#f0b9a6" : colors.ink3 }}>{label}</Text>
    </Pressable>
  );
}

function Legend({ color, ring, label }: { color?: string; ring?: boolean; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: ring ? "transparent" : color, borderWidth: ring ? 1.5 : 0, borderColor: colors.amber }} />
      <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{label}</Text>
    </View>
  );
}
