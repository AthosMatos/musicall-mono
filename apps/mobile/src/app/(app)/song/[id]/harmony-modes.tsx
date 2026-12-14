/**
 * Brilho / modo: the same scale degrees in another mode of the same tonic, from the brightest
 * (Lídio) to the darkest (Lócrio). Listen, save as a variation section, or use it in the section.
 */
import { useRealm } from "@/db";
import { appendVariation, commitSheet, replaceChords, undoSheet } from "@/features/harmony/sheet-edits";
import {
  AMBER_BORDER,
  AMBER_LIGHT,
  CHORD_COLOR,
  EmptyHarmony,
  Grid,
  Label,
  playPreview,
  ScreenTitle,
  SoundRow,
  Toast,
  useToast,
} from "@/features/harmony/ui";
import { inSection, ofSection, theSection, useHarmonySection } from "@/features/harmony/use-harmony-section";
import { serializeSheet } from "@/music/markup";
import { keyTonicName, MODES, modeIndexOf, modeScale, modeTip, reharmonizeDetailed, romanNumeral } from "@/music/theory";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type AccessibilityActionEvent, ScrollView, StyleSheet, Text, View } from "react-native";
import { Press } from "@/components/ui/press";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";

/** Card tint per mode, bright → dark. */
const SHADES = ["#2a2416", "#252014", "#221d13", "#1f1a12", "#1c1810", "#1a160f", "#18140e"];
const STOP = 20;
const LAST = MODES.length - 1;

/** "Dórico", "Jônio", "Eólio" (without the "(maior)" / "(menor)" hint). */
function modeShortName(i: number): string {
  return MODES[i].name.replace(/\s*\(.*\)\s*$/, "");
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** 7-stop bright → dark slider: tap a stop or drag along the track. */
function BrightnessSlider({ value, onChange }: { value: number; onChange: (i: number) => void }) {
  const [width, setWidth] = useState(0);
  const pick = (x: number) => {
    if (width <= STOP) return;
    const i = Math.round(((x - STOP / 2) / (width - STOP)) * LAST);
    onChange(Math.max(0, Math.min(LAST, i)));
  };
  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-6, 6])
    .failOffsetY([-12, 12])
    .onStart((e) => pick(e.x))
    .onUpdate((e) => pick(e.x));
  const stopX = (i: number) => STOP / 2 + (i * (width - STOP)) / LAST;

  function onA11yAction(e: AccessibilityActionEvent) {
    if (e.nativeEvent.actionName === "increment") onChange(Math.max(0, value - 1));
    if (e.nativeEvent.actionName === "decrement") onChange(Math.min(LAST, value + 1));
  }

  return (
    <View style={styles.sliderCard}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingBottom: 10 }}>
        <Text style={styles.sliderEnd}>☀ mais claro</Text>
        <Text style={styles.sliderEnd}>mais escuro ☾</Text>
      </View>
      <GestureDetector gesture={pan}>
        <View
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Modo, do mais claro ao mais escuro"
          accessibilityValue={{ text: MODES[value].name }}
          accessibilityActions={[{ name: "increment", label: "Mais claro" }, { name: "decrement", label: "Mais escuro" }]}
          onAccessibilityAction={onA11yAction}
          style={{ height: 28 }}
        >
          <LinearGradient
            colors={[AMBER_LIGHT, colors.accent, colors.accentDeep, colors.borderStrong]}
            locations={[0, 0.45, 0.8, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ position: "absolute", left: STOP / 2, right: STOP / 2, top: 11, height: 6, borderRadius: 3 }}
          />
          <View style={{ ...StyleSheet.absoluteFillObject, flexDirection: "row", justifyContent: "space-between" }}>
            {MODES.map((m, i) => {
              const on = i === value;
              const size = on ? 22 : 14;
              return (
                <Press key={m.id} onPress={() => onChange(i)} hitSlop={{ top: 8, bottom: 8 }} style={{ width: STOP, height: 28, alignItems: "center", justifyContent: "center", overflow: "visible" }}>
                  <View
                    style={{
                      width: size,
                      height: size,
                      borderRadius: size / 2,
                      backgroundColor: on ? colors.ink : colors.bg,
                      borderWidth: 2,
                      borderColor: on ? colors.accent : "#5a4d3e",
                    }}
                  />
                </Press>
              );
            })}
          </View>
        </View>
      </GestureDetector>
      <View style={{ height: 14, marginTop: 6 }}>
        {width > 0 &&
          MODES.map((m, i) => (
            <Text
              key={m.id}
              numberOfLines={1}
              style={{
                position: "absolute",
                left: stopX(i) - 22,
                width: 44,
                textAlign: "center",
                fontFamily: fonts.ui,
                fontSize: 9,
                color: i === value ? colors.ink : colors.meta,
              }}
            >
              {m.short}
            </Text>
          ))}
      </View>
    </View>
  );
}

export default function HarmonyModesScreen() {
  const { t } = useTranslation();
  const { id = "", section } = useLocalSearchParams<{ id: string; section?: string }>();
  const realm = useRealm();
  const h = useHarmonySection(id, section, { stableKey: true });
  const home = h.key ? modeIndexOf(h.key) : 1;
  const [idx, setIdx] = useState(home);
  const { toast, show, hide } = useToast();

  if (!h.song || h.song.deletedAt != null) {
    return (
      <SafeAreaView style={styles.screen} edges={["bottom"]}>
        <Text style={styles.notFound}>{t("song.notFound")}</Text>
      </SafeAreaView>
    );
  }

  const key = h.key;
  const sec = h.section;
  if (!key || !sec) {
    return (
      <SafeAreaView style={styles.screen} edges={["bottom"]}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenTitle title="Brilho / modo" />
          <EmptyHarmony songId={id} name={h.sectionsWithChords.length ? h.name : ""} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const mode = MODES[idx];
  const rh = reharmonizeDetailed(h.chords, key, idx);
  // Only real changes are written; a mere respelling keeps the chord as the user wrote it.
  const shown = rh.map((c, i) => (c.changed ? c.chord : h.chords[i]));
  const pairs = h.chords.map((c, i): [string, string] => [c, shown[i]]).filter(([from, to]) => from !== to);
  const changed = pairs.length > 0;
  const romans = h.chords.map((c) => romanNumeral(c, key));
  const scale = modeScale(key, idx);
  const tip = modeTip(key, idx) + (idx === home ? ` É assim que ${theSection(sec)} está hoje.` : "");

  function choose(i: number) {
    setIdx(i);
    hide();
  }

  function listen() {
    playPreview(shown, h.instrument);
    show(`▶ Tocando ${shown.join(" – ")} (${mode.name})`);
  }

  function saveVariation() {
    if (!sec || !changed) return;
    const label = `${h.name} (${modeShortName(idx)})`;
    const next = appendVariation(h.text, sec, label, pairs);
    const undo = commitSheet(realm, id, h.text, next, h.sheetPart, pairs.map(([, to]) => to));
    show(`Variação “${label}” salva no fim da Folha. ${capitalize(theSection(sec))} original não mudou.`, () => undoSheet(realm, id, undo));
  }

  function applyToSection() {
    if (!sec || !changed) return;
    const next = replaceChords(h.sheet, h.sectionIdx, pairs);
    if (next === h.sheet) return;
    const undo = commitSheet(realm, id, h.text, serializeSheet(next), h.sheetPart, pairs.map(([, to]) => to));
    show(`${h.name} agora é ${shown.join(" – ")}. Folha e Cifra atualizadas.`, () => undoSheet(realm, id, undo));
  }

  return (
    <SafeAreaView style={styles.screen} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle title={`Brilho ${ofSection(sec)}`} right={`centro em ${keyTonicName(key)}`} />
        <Text style={{ fontFamily: fonts.ui, fontSize: 13, lineHeight: 19, color: colors.ink3 }}>
          Mesmos graus ({romans.join(" → ")}), outro modo. Arraste para deixar mais claro ou mais escuro.
        </Text>

        <BrightnessSlider value={idx} onChange={choose} />

        <View style={[styles.modeCard, { backgroundColor: SHADES[idx] }]}>
          <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 8 }}>
            <Text style={{ fontFamily: fonts.uiBold, fontSize: 22, color: colors.ink }}>{mode.name}</Text>
            <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: AMBER_LIGHT, flexShrink: 1 }}>tende a soar {mode.mood}</Text>
          </View>
          <View style={{ marginTop: 12 }}>
            <Grid
              items={rh}
              renderItem={(c, i) => (
                <View
                  accessible
                  accessibilityLabel={`${shown[i]}, grau ${c.roman}${c.changed ? `, muda de ${h.chords[i]}` : ""}`}
                  style={[styles.modeChord, { borderColor: c.changed ? colors.amber : colors.borderStrong }]}
                >
                  <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.monoSemiBold, fontSize: 19, color: CHORD_COLOR }}>
                    {shown[i]}
                  </Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.mono, fontSize: 11, color: c.changed ? AMBER_LIGHT : colors.meta }}>
                    {c.roman}
                  </Text>
                </View>
              )}
            />
          </View>
          <Label style={{ paddingTop: 14, paddingBottom: 6 }}>escala · notas que mudam em âmbar</Label>
          <View style={{ flexDirection: "row", gap: 4 }} accessible accessibilityLabel={`Escala: ${scale.map((n) => n.note).join(", ")}`}>
            {scale.map((n, i) => (
              <View key={i} style={[styles.scaleNote, { backgroundColor: n.changed ? "rgba(207,155,63,0.18)" : colors.bg }]}>
                <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 12, color: n.changed ? AMBER_LIGHT : colors.ink2 }}>{n.note}</Text>
              </View>
            ))}
          </View>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.meta, marginTop: 10 }}>{tip}</Text>
        </View>

        <SoundRow chords={shown} onPicked={(label) => show(`▶ Som: ${label}`)} />

        <View style={{ flexDirection: "row", gap: 8 }}>
          <Press
            onPress={listen}
            accessibilityRole="button"
            accessibilityLabel={`Ouvir em ${mode.name}`}
            style={({ pressed }) => [styles.listenBtn, pressed && { backgroundColor: colors.surfaceActive }]}
          >
            <Ionicons name="play" size={16} color={colors.ink2} />
          </Press>
          <Press
            onPress={saveVariation}
            disabled={!changed}
            accessibilityRole="button"
            accessibilityState={{ disabled: !changed }}
            style={({ pressed }) => [styles.variationBtn, !changed && styles.disabled, pressed && { opacity: 0.75 }]}
          >
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.ui, fontSize: 14, color: AMBER_LIGHT }}>
              Salvar como variação
            </Text>
          </Press>
          <Press
            onPress={applyToSection}
            disabled={!changed}
            accessibilityRole="button"
            accessibilityState={{ disabled: !changed }}
            style={({ pressed }) => [styles.applyBtn, !changed && styles.disabled, pressed && { opacity: 0.85 }]}
          >
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.uiSemiBold, fontSize: 14, color: colors.onAccent }}>
              Usar {inSection(sec)}
            </Text>
          </Press>
        </View>
        {!changed && (
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta }}>
            {idx === home ? "Este é o modo atual: escolha outro para comparar." : `Em ${mode.name}, estes acordes ficam iguais.`}
          </Text>
        )}
      </ScrollView>
      <Toast toast={toast} onHide={hide} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  notFound: { fontFamily: fonts.mono, color: colors.meta, padding: 24 },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 96, gap: 14 },
  sliderCard: {
    paddingTop: 14,
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sliderEnd: { fontFamily: fonts.ui, fontSize: 11, color: colors.meta },
  modeCard: { padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.borderStrong },
  modeChord: {
    alignItems: "center",
    gap: 3,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 12,
    backgroundColor: colors.bg,
    borderWidth: 1.5,
  },
  scaleNote: { flex: 1, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  listenBtn: {
    width: 52,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  variationBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AMBER_BORDER,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  applyBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  disabled: { opacity: 0.4 },
});
