/**
 * Raio-X: one section's progression read in its key — roman numerals and functions, the likely key,
 * how it tends to sound, tension per chord, the circle of fifths and scales for a solo.
 */
import { CircleOfFifths, ConfidenceRing } from "@/features/harmony/circle-of-fifths";
import {
  AMBER_BG,
  AMBER_BORDER,
  AMBER_LIGHT,
  Card,
  CHORD_COLOR,
  EmptyHarmony,
  FUNCTION_COLOR,
  Grid,
  keyDisplay,
  Label,
  Pill,
  playPreview,
  ScreenTitle,
} from "@/features/harmony/ui";
import { harmonyHref, type HarmonySection, useHarmonySection } from "@/features/harmony/use-harmony-section";
import {
  chordOrigin,
  FUNCTION_LABELS,
  harmonicFunction,
  type Key,
  keyLabelPt,
  keyName,
  progressionMood,
  romanNumeral,
  scaleSuggestions,
  tension,
} from "@/music/theory";
import { colors, fonts } from "@/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Press } from "@/components/ui/press";
import { SafeAreaView } from "react-native-safe-area-context";

/** Short function caption for a chord card ("repouso", "V do ii", "emprestado"…). */
function functionCaption(chord: string, key: Key): { short: string; long: string } {
  const fn = harmonicFunction(chord, key);
  if (fn !== "borrowed") return { short: FUNCTION_LABELS[fn], long: FUNCTION_LABELS[fn] };
  const origin = chordOrigin(chord, key);
  if (origin.kind === "secondary") return { short: /\((.*)\)/.exec(origin.label)?.[1] ?? "secundária", long: origin.label };
  if (origin.kind === "borrowed") return { short: FUNCTION_LABELS.borrowed, long: origin.label };
  return { short: "cromático", long: "cromático, fora do tom" };
}

function tensionWord(t: number): string {
  return t < 0.35 ? "baixa" : t < 0.65 ? "média" : "alta";
}

export default function HarmonyLensScreen() {
  const { t } = useTranslation();
  const { id = "", section } = useLocalSearchParams<{ id: string; section?: string }>();
  const h = useHarmonySection(id, section);

  if (!h.song || h.song.deletedAt != null) {
    return (
      <SafeAreaView style={styles.screen} edges={["bottom"]}>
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
        <ScreenTitle title={h.name ? `Raio-X · ${h.name}` : "Raio-X"} right={h.sheetPart ? `parte ${h.sheetPart.name}` : undefined} />

        {switcher.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -16, flexGrow: 0 }}
            contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}
            accessibilityRole="radiogroup"
            accessibilityLabel="Seção"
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
  const mood = progressionMood(h.chords, key);
  const scales = scaleSuggestions(key, h.chords);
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
              accessibilityLabel={`${c}, grau ${roman}, ${caption.long}`}
              accessibilityHint="Toque para ouvir"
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
          <Label>{h.keySource === "song" ? "tom da música" : "tom provável"}</Label>
          <Text style={{ fontFamily: fonts.uiBold, fontSize: 20, color: colors.ink, marginTop: 2 }}>{keyDisplay(key)}</Text>
          {h.alternatives.length > 0 && (
            <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta, marginTop: 2 }}>
              também possível: {h.alternatives.map((k) => `${keyName(k)} (${k.mode === "minor" ? "menor" : "maior"})`).join(", ")}
            </Text>
          )}
        </View>
        <ConfidenceRing
          value={h.confidence}
          label={h.keySource === "song" ? `Os acordes combinam ${pct}% com ${keyLabelPt(key)}` : `Confiança de ${pct}% em ${keyLabelPt(key)}`}
        />
      </Card>

      {/* mood */}
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingBottom: 8 }}>
          <Label>tende a soar…</Label>
          {mood.pattern && <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.meta }}>{mood.pattern}</Text>}
        </View>
        {mood.tags.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingBottom: 8 }}>
            {mood.tags.map((tag) => (
              <View key={tag} style={styles.moodTag}>
                <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: AMBER_LIGHT }}>{tag}</Text>
              </View>
            ))}
          </View>
        )}
        <Text style={{ fontFamily: fonts.ui, fontSize: 13, lineHeight: 19, color: colors.ink2 }}>{mood.text}</Text>
      </Card>

      {/* tension + circle of fifths */}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Card style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 12 }}>
          <View
            accessible
            accessibilityLabel={`Tensão: ${h.chords.map((c, i) => `${c} ${tensionWord(tensions[i])}`).join(", ")}`}
            style={{ flex: 1 }}
          >
            <Label style={{ paddingBottom: 8 }}>tensão</Label>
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
          <Label style={{ paddingHorizontal: 4, paddingTop: 2 }}>círculo de 5ªs</Label>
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
          <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 14, color: colors.onAccent }}>Mudar sentimento</Text>
        </Press>
        <Press
          onPress={() => router.push(harmonyHref("harmony-modes", songId, h.sectionIdx))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.amberBtn, pressed && { opacity: 0.75 }]}
        >
          <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: AMBER_LIGHT }}>Brilho / modo</Text>
        </Press>
      </View>

      {/* scales for a solo */}
      {scales.length > 0 && (
        <View style={styles.scales}>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.meta }}>
            Escalas para o solo: <Text style={{ fontFamily: fonts.uiBold, color: colors.ink2 }}>{scales[0]}</Text>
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
