/**
 * Raio-X: one section's progression read in its key — roman numerals and functions, the likely key,
 * how it tends to sound, tension per chord, the circle of fifths and scales for a solo.
 */
import { BackButton } from "@/components/ui/back-button";
import { CircleOfFifths, ConfidenceRing } from "@/features/harmony/circle-of-fifths";
import {
  functionCaption,
  keyDisplay,
  keyLabel,
  modeWord,
  moodPatternLabel,
  moodTag,
  moodText,
  scaleName,
  tensionWord,
} from "@/features/harmony/text";
import {
  AMBER_BG,
  AMBER_BORDER,
  AMBER_LIGHT,
  Card,
  CHORD_COLOR,
  EmptyHarmony,
  FUNCTION_COLOR,
  Grid,
  Label,
  Pill,
  playPreview,
  ScreenTitle,
} from "@/features/harmony/ui";
import { harmonyHref, type HarmonySection, useHarmonySection } from "@/features/harmony/use-harmony-section";
import { harmonicFunction, type Key, keyName, progressionMood, romanNumeral, scaleSuggestions, tension } from "@/music/theory";
import { colors, fonts } from "@/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Press } from "@/components/ui/press";
import { SafeAreaView } from "react-native-safe-area-context";

export default function HarmonyLensScreen() {
  const { t } = useTranslation();
  const { id = "", section } = useLocalSearchParams<{ id: string; section?: string }>();
  const h = useHarmonySection(id, section);

  if (!h.song || h.song.deletedAt != null) {
    return (
      <SafeAreaView style={styles.screen} edges={["bottom"]}>
        <BackButton style={{ marginLeft: 12, marginTop: 8 }} />
        <Text style={styles.notFound}>{t("song.notFound")}</Text>
      </SafeAreaView>
    );
  }

  // Name repeated sections "Verso", "Verso 2"… in the switcher.
  const seen: Record<string, number> = {};
  const switcher = h.sectionsWithChords.map((s) => {
    seen[s.name] = (seen[s.name] ?? 0) + 1;
    return { ...s, label: seen[s.name] > 1 ? `${s.name} ${seen[s.name]}` : s.name };
  });

  return (
    <SafeAreaView style={styles.screen} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle
          title={h.name ? t("harmony.lens.titleNamed", { name: h.name }) : t("harmony.lens.title")}
          right={h.sheetPart ? t("harmony.lens.part", { name: h.sheetPart.name }) : undefined}
        />

        {switcher.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -16, flexGrow: 0 }}
            contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}
            accessibilityRole="radiogroup"
            accessibilityLabel={t("harmony.lens.sectionA11y")}
          >
            {switcher.map((s) => (
              <Pill key={s.index} label={s.label} active={s.index === h.sectionIdx} height={30} role="radio" onPress={() => router.setParams({ section: String(s.index) })} />
            ))}
          </ScrollView>
        )}

        {h.key ? <LensBody h={h} keyObj={h.key} songId={id} /> : <EmptyHarmony songId={id} name={h.sectionsWithChords.length ? h.name : ""} />}
      </ScrollView>
    </SafeAreaView>
  );
}

function LensBody({ h, keyObj: key, songId }: { h: HarmonySection; keyObj: Key; songId: string }) {
  const { t } = useTranslation();
  const mood = progressionMood(h.chords, key);
  const patternLabel = moodPatternLabel(mood);
  const scales = scaleSuggestions(key, h.chords).map(scaleName);
  const pct = Math.round(h.confidence * 100);
  const tensions = h.chords.map((c) => tension(c, key));

  return (
    <>
      {/* chords with roman numeral + function */}
      <Grid
        items={h.chords}
        renderItem={(c) => {
          const fn = harmonicFunction(c, key);
          const color = FUNCTION_COLOR[fn];
          const caption = functionCaption(c, key);
          const roman = romanNumeral(c, key);
          return (
            <Press
              onPress={() => playPreview([c], h.instrument)}
              accessibilityRole="button"
              accessibilityLabel={`${t("harmony.chordDegree", { chord: c, roman })}, ${caption.long}`}
              accessibilityHint={t("harmony.lens.tapToListen")}
              style={({ pressed }) => [styles.chordCard, pressed && { backgroundColor: colors.surfaceActive }]}
            >
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.monoSemiBold, fontSize: 20, color: CHORD_COLOR }}>
                {c}
              </Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.monoSemiBold, fontSize: 14, color }}>
                {roman}
              </Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.ui, fontSize: 10, color }}>
                {caption.short}
              </Text>
            </Press>
          );
        }}
      />

      {/* likely key */}
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Label>{h.keySource === "song" ? t("harmony.lens.songKey") : t("harmony.lens.likelyKey")}</Label>
          <Text style={{ fontFamily: fonts.uiBold, fontSize: 20, color: colors.ink, marginTop: 2 }}>{keyDisplay(key)}</Text>
          {h.alternatives.length > 0 && (
            <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta, marginTop: 2 }}>
              {t("harmony.lens.alsoPossible", { keys: h.alternatives.map((k) => `${keyName(k)} (${modeWord(k.mode)})`).join(", ") })}
            </Text>
          )}
        </View>
        <ConfidenceRing
          value={h.confidence}
          label={t(h.keySource === "song" ? "harmony.lens.matchA11y" : "harmony.lens.confidenceA11y", { pct, key: keyLabel(key) })}
        />
      </Card>

      {/* mood */}
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingBottom: 8 }}>
          <Label>{t("harmony.lens.tendsToSound")}</Label>
          {patternLabel && <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.meta }}>{patternLabel}</Text>}
        </View>
        {mood.tags.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingBottom: 8 }}>
            {mood.tags.map((tag) => (
              <View key={tag} style={styles.moodTag}>
                <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: AMBER_LIGHT }}>{moodTag(tag)}</Text>
              </View>
            ))}
          </View>
        )}
        <Text style={{ fontFamily: fonts.ui, fontSize: 13, lineHeight: 19, color: colors.ink2 }}>{moodText(mood)}</Text>
      </Card>

      {/* tension + circle of fifths */}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Card style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 12 }}>
          <View
            accessible
            accessibilityLabel={t("harmony.lens.tensionA11y", { list: h.chords.map((c, i) => `${c} ${tensionWord(tensions[i])}`).join(", ") })}
            style={{ flex: 1 }}
          >
            <Label style={{ paddingBottom: 8 }}>{t("harmony.lens.tension")}</Label>
            <View style={{ flex: 1, minHeight: 70, flexDirection: "row", gap: h.chords.length > 5 ? 4 : 8 }}>
              {h.chords.map((c, i) => (
                <View key={`${c}-${i}`} style={{ flex: 1, alignItems: "center", gap: 4 }}>
                  <View style={{ flex: 1, width: "100%", justifyContent: "flex-end" }}>
                    <View
                      style={{
                        width: "100%",
                        height: `${Math.max(8, Math.round(tensions[i] * 100))}%`,
                        borderTopLeftRadius: 6,
                        borderTopRightRadius: 6,
                        borderBottomLeftRadius: 2,
                        borderBottomRightRadius: 2,
                        backgroundColor: FUNCTION_COLOR[harmonicFunction(c, key)],
                      }}
                    />
                  </View>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.meta }}>
                    {c}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </Card>
        <Card style={{ width: 172, paddingVertical: 8, paddingHorizontal: 8 }}>
          <Label style={{ paddingHorizontal: 4, paddingTop: 2 }}>{t("harmony.lens.circle")}</Label>
          <CircleOfFifths keyObj={key} chords={h.chords} />
        </Card>
      </View>

      {/* next steps */}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Press
          onPress={() => router.push(harmonyHref("harmony-mutate", songId, h.sectionIdx))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
        >
          <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 14, color: colors.onAccent }}>{t("harmony.mutate.title")}</Text>
        </Press>
        <Press
          onPress={() => router.push(harmonyHref("harmony-modes", songId, h.sectionIdx))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.amberBtn, pressed && { opacity: 0.75 }]}
        >
          <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: AMBER_LIGHT }}>{t("harmony.modes.title")}</Text>
        </Press>
      </View>

      {/* scales for a solo */}
      {scales.length > 0 && (
        <View style={styles.scales}>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.meta }}>
            {t("harmony.lens.scales")} <Text style={{ fontFamily: fonts.uiBold, color: colors.ink2 }}>{scales[0]}</Text>
            {scales.length > 1 ? `, ${scales.slice(1).join(", ")}` : ""}
          </Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  notFound: { fontFamily: fonts.mono, color: colors.meta, padding: 24 },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 28, gap: 10 },
  chordCard: {
    alignItems: "center",
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  moodTag: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: AMBER_BG,
    borderWidth: 1,
    borderColor: AMBER_BORDER,
  },
  primaryBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  amberBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AMBER_BORDER,
    alignItems: "center",
    justifyContent: "center",
  },
  scales: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.borderDrag,
  },
});
