/**
 * Mudar sentimento: pick a chord of the section's progression and a feeling, hear up to three
 * substitutions in context and apply one to the section (with Undo).
 */
import { BackButton } from "@/components/ui/back-button";
import { useRealm } from "@/db";
import { commitSheet, undoSheet } from "@/features/harmony/sheet-edits";
import { feelingLabel, functionLabel, keyLabel, substitutionTitle, substitutionWhy } from "@/features/harmony/text";
import {
  CHORD_COLOR,
  EmptyHarmony,
  Grid,
  Label,
  Pill,
  playPreview,
  ScreenTitle,
  SoundRow,
  Toast,
  useToast,
} from "@/features/harmony/ui";
import { inSection, useHarmonySection } from "@/features/harmony/use-harmony-section";
import { replaceChordInSection, serializeSheet } from "@/music/markup";
import { type FeelingId, FEELINGS, isDiatonic, romanNumeral, type Substitution, substitutions } from "@/music/theory";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Press } from "@/components/ui/press";
import { SafeAreaView } from "react-native-safe-area-context";

/** FEELINGS in columns of two, for the 2-row horizontal grid. */
const FEELING_COLUMNS = FEELINGS.reduce<FeelingId[][]>((cols, f, i) => {
  if (i % 2 === 0) cols.push([f]);
  else cols[cols.length - 1].push(f);
  return cols;
}, []);

export default function HarmonyMutateScreen() {
  const { t } = useTranslation();
  const { id = "", section } = useLocalSearchParams<{ id: string; section?: string }>();
  const realm = useRealm();
  const h = useHarmonySection(id, section, { stableKey: true });
  // The progression as it was when the screen opened, to mark what changed.
  const [base] = useState(h.chords);
  const [selRaw, setSel] = useState(h.chords.length > 1 ? 1 : 0);
  const [feel, setFeel] = useState<FeelingId>(FEELINGS[0]);
  const { toast, show, hide } = useToast();

  if (!h.song || h.song.deletedAt != null) {
    return (
      <SafeAreaView style={styles.screen} edges={["bottom"]}>
        <BackButton style={{ marginLeft: 12, marginTop: 8 }} />
        <Text style={styles.notFound}>{t("song.notFound")}</Text>
      </SafeAreaView>
    );
  }

  const key = h.key;
  const sec = h.section;
  const sel = Math.min(selRaw, Math.max(0, h.chords.length - 1));
  const selected = h.chords[sel] ?? null;
  const subs = key && selected ? substitutions(selected, key, feel) : [];
  const feelLabel = feelingLabel(feel);

  function listen(s: Substitution) {
    if (!selected) return;
    // Applying swaps every occurrence of the chord in the section, so the preview does too.
    const prog = h.chords.map((c) => (c === selected ? s.chord : c));
    playPreview(prog, h.instrument);
    show(`▶ ${t("harmony.mutate.playing", { chords: prog.join(" – "), chord: s.chord })}`);
  }

  function apply(s: Substitution) {
    if (!sec || !selected) return;
    const next = replaceChordInSection(h.sheet, h.sectionIdx, selected, s.chord);
    if (next === h.sheet) {
      show(t("harmony.mutate.notFound", { chord: selected, section: inSection(sec) }));
      return;
    }
    const undo = commitSheet(realm, id, h.text, serializeSheet(next), h.sheetPart, [s.chord]);
    show(t("harmony.mutate.applied", { from: selected, to: s.chord, section: inSection(sec) }), () => undoSheet(realm, id, undo));
  }

  return (
    <SafeAreaView style={styles.screen} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle title={t("harmony.mutate.title")} right={key ? t("harmony.mutate.subtitle", { name: h.name, key: keyLabel(key) }) : h.name} />

        {!key || !sec ? (
          <EmptyHarmony songId={id} name={h.sectionsWithChords.length ? h.name : ""} />
        ) : (
          <>
            <View>
              <Label style={{ paddingBottom: 6 }}>{t("harmony.mutate.pickChord")}</Label>
              <Grid
                items={h.chords}
                renderItem={(c, i) => {
                  const on = i === sel;
                  const changed = base.length === h.chords.length && base[i] !== c;
                  const inKey = isDiatonic(c, key);
                  const roman = romanNumeral(c, key);
                  return (
                    <Press
                      onPress={() => {
                        setSel(i);
                        hide();
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={[
                        t("harmony.chordDegree", { chord: c, roman }),
                        inKey ? "" : t("harmony.outOfKey"),
                        changed ? t("harmony.mutate.changed") : "",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                      style={[
                        styles.progChord,
                        {
                          borderColor: on ? CHORD_COLOR : changed ? colors.amber : colors.borderStrong,
                          backgroundColor: on ? "rgba(143,184,222,0.1)" : colors.surface,
                        },
                      ]}
                    >
                      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.monoSemiBold, fontSize: 18, color: CHORD_COLOR }}>
                        {c}
                      </Text>
                      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.mono, fontSize: 12, color: inKey ? colors.meta : colors.amber }}>
                        {roman}
                      </Text>
                    </Press>
                  );
                }}
              />
            </View>

            <View>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingBottom: 6 }}>
                <Label>{t("harmony.mutate.wantItToSound")}</Label>
                <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{t("harmony.mutate.feelingCount", { count: FEELINGS.length })}</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginRight: -16, flexGrow: 0 }}
                contentContainerStyle={{ gap: 6, paddingRight: 16, paddingBottom: 2 }}
                accessibilityRole="radiogroup"
                accessibilityLabel={t("harmony.mutate.feelingA11y")}
              >
                {FEELING_COLUMNS.map((col) => (
                  <View key={col[0]} style={{ gap: 6 }}>
                    {col.map((f) => (
                      <Pill
                        key={f}
                        label={feelingLabel(f)}
                        active={f === feel}
                        role="radio"
                        onPress={() => {
                          setFeel(f);
                          hide();
                        }}
                      />
                    ))}
                  </View>
                ))}
              </ScrollView>
            </View>

            <SoundRow chords={h.chords} onPicked={(label) => show(`▶ ${t("harmony.sound.picked", { name: label })}`)} />

            <View style={{ gap: 8 }}>
              {subs.length === 0 && selected && (
                <View style={styles.noSubs}>
                  <Text style={{ fontFamily: fonts.ui, fontSize: 13, lineHeight: 19, color: colors.ink3 }}>
                    {t("harmony.mutate.noSubs", { feeling: feelLabel, chord: selected })}
                  </Text>
                </View>
              )}
              {subs.map((s) => (
                <View key={s.chord} style={styles.subCard}>
                  <View style={{ width: 64, alignItems: "center" }}>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.monoSemiBold, fontSize: 17, color: CHORD_COLOR }}>
                      {s.chord}
                    </Text>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.amber, marginTop: 2 }}>
                      {s.roman}
                    </Text>
                    {!s.inKey && <Text style={{ fontFamily: fonts.mono, fontSize: 9, color: colors.amber, marginTop: 1 }}>{functionLabel("borrowed")}</Text>}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 14, color: colors.ink }}>{substitutionTitle(s)}</Text>
                    <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.ink3, marginTop: 2 }}>{substitutionWhy(s, key)}</Text>
                  </View>
                  <View style={{ gap: 6 }}>
                    <Press
                      onPress={() => listen(s)}
                      accessibilityRole="button"
                      accessibilityLabel={t("harmony.mutate.listenA11y", { chord: s.chord })}
                      style={({ pressed }) => [styles.listenBtn, pressed && { backgroundColor: colors.surfaceActive }]}
                    >
                      <Ionicons name="play" size={13} color={colors.ink2} />
                    </Press>
                    <Press
                      onPress={() => apply(s)}
                      accessibilityRole="button"
                      accessibilityLabel={t("harmony.mutate.applyA11y", { from: selected, to: s.chord, section: inSection(sec) })}
                      style={({ pressed }) => [styles.applyBtn, pressed && { opacity: 0.85 }]}
                    >
                      <Ionicons name="checkmark" size={18} color={colors.onAccent} />
                    </Press>
                  </View>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
      <Toast toast={toast} onHide={hide} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  notFound: { fontFamily: fonts.mono, color: colors.meta, padding: 24 },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 96, gap: 12 },
  progChord: {
    height: 64,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingHorizontal: 4,
  },
  subCard: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  listenBtn: {
    width: 40,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  applyBtn: {
    width: 40,
    height: 32,
    borderRadius: 8,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  noSubs: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.borderDrag,
  },
});
