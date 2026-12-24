/**
 * Brilho / modo: the same scale degrees in another mode of the same tonic, from the brightest
 * (Lídio) to the darkest (Lócrio). Listen, save as a variation section, or use it in the section.
 */
import { BackButton } from "@/components/ui/back-button";
import { useRealm } from "@/db";
import { appendVariation, commitSheet, replaceChords, undoSheet } from "@/features/harmony/sheet-edits";
import { modeText, modeTip } from "@/features/harmony/text";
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
import { inSection, ofSection, sectionGender, theSection, useHarmonySection } from "@/features/harmony/use-harmony-section";
import { sectionName } from "@/i18n/labels";
import { serializeSheet } from "@/music/markup";
import { keyTonicName, MODES, modeIndexOf, modeScale, reharmonizeDetailed, romanNumeral } from "@/music/theory";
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

/** 7-stop bright → dark slider: tap a stop or drag along the track. */
function BrightnessSlider({ value, onChange }: { value: number; onChange: (i: number) => void }) {
  const { t } = useTranslation();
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
        <Text style={styles.sliderEnd}>☀ {t("harmony.modes.brighterEnd")}</Text>
        <Text style={styles.sliderEnd}>{t("harmony.modes.darkerEnd")} ☾</Text>
      </View>
      <GestureDetector gesture={pan}>
        <View
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t("harmony.modes.sliderA11y")}
          accessibilityValue={{ text: modeText(value, "name") }}
          accessibilityActions={[
            { name: "increment", label: t("harmony.modes.brighterAction") },
            { name: "decrement", label: t("harmony.modes.darkerAction") },
          ]}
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
              {modeText(i, "short")}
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
        <BackButton style={{ marginLeft: 12, marginTop: 8 }} />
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
          <ScreenTitle title={t("harmony.modes.title")} />
          <EmptyHarmony songId={id} name={h.sectionsWithChords.length ? h.name : ""} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const modeName = modeText(idx, "name");
  const rh = reharmonizeDetailed(h.chords, key, idx);
  // Only real changes are written; a mere respelling keeps the chord as the user wrote it.
  const shown = rh.map((c, i) => (c.changed ? c.chord : h.chords[i]));
  const pairs = h.chords.map((c, i): [string, string] => [c, shown[i]]).filter(([from, to]) => from !== to);
  const changed = pairs.length > 0;
  const romans = h.chords.map((c) => romanNumeral(c, key));
  const scale = modeScale(key, idx);
  const tip = modeTip(key, idx) + (idx === home ? ` ${t("harmony.modes.currentHint", { section: theSection(sec) })}` : "");

  function choose(i: number) {
    setIdx(i);
    hide();
  }

  function listen() {
    playPreview(shown, h.instrument);
    show(`▶ ${t("harmony.modes.playing", { chords: shown.join(" – "), mode: modeName })}`);
  }

  function saveVariation() {
    if (!sec || !changed) return;
    const label = `${h.name} (${modeText(idx, "plain")})`;
    const next = appendVariation(h.text, sec, label, pairs);
    const undo = commitSheet(realm, id, h.text, next, h.sheetPart, pairs.map(([, to]) => to));
    show(t(`harmony.modes.variationSaved.${sectionGender(sec)}`, { label, name: sectionName(sec) }), () => undoSheet(realm, id, undo));
  }

  function applyToSection() {
    if (!sec || !changed) return;
    const next = replaceChords(h.sheet, h.sectionIdx, pairs);
    if (next === h.sheet) return;
    const undo = commitSheet(realm, id, h.text, serializeSheet(next), h.sheetPart, pairs.map(([, to]) => to));
    show(t("harmony.modes.applied", { name: h.name, chords: shown.join(" – ") }), () => undoSheet(realm, id, undo));
  }

  return (
    <SafeAreaView style={styles.screen} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle
          title={t("harmony.modes.titleSection", { section: ofSection(sec) })}
          right={t("harmony.modes.center", { note: keyTonicName(key) })}
        />
        <Text style={{ fontFamily: fonts.ui, fontSize: 13, lineHeight: 19, color: colors.ink3 }}>
          {t("harmony.modes.intro", { romans: romans.join(" → ") })}
        </Text>

        <BrightnessSlider value={idx} onChange={choose} />

        <View style={[styles.modeCard, { backgroundColor: SHADES[idx] }]}>
          <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 8 }}>
            <Text style={{ fontFamily: fonts.uiBold, fontSize: 22, color: colors.ink }}>{modeName}</Text>
            <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: AMBER_LIGHT, flexShrink: 1 }}>
              {t("harmony.modes.tendsToSound", { mood: modeText(idx, "mood") })}
            </Text>
          </View>
          <View style={{ marginTop: 12 }}>
            <Grid
              items={rh}
              renderItem={(c, i) => (
                <View
                  accessible
                  accessibilityLabel={[
                    t("harmony.chordDegree", { chord: shown[i], roman: c.roman }),
                    c.changed ? t("harmony.modes.changesFrom", { chord: h.chords[i] }) : "",
                  ]
                    .filter(Boolean)
                    .join(", ")}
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
          <Label style={{ paddingTop: 14, paddingBottom: 6 }}>{t("harmony.modes.scaleLabel")}</Label>
          <View
            style={{ flexDirection: "row", gap: 4 }}
            accessible
            accessibilityLabel={t("harmony.modes.scaleA11y", { notes: scale.map((n) => n.note).join(", ") })}
          >
            {scale.map((n, i) => (
              <View key={i} style={[styles.scaleNote, { backgroundColor: n.changed ? "rgba(207,155,63,0.18)" : colors.bg }]}>
                <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 12, color: n.changed ? AMBER_LIGHT : colors.ink2 }}>{n.note}</Text>
              </View>
            ))}
          </View>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.meta, marginTop: 10 }}>{tip}</Text>
        </View>

        <SoundRow chords={shown} onPicked={(label) => show(`▶ ${t("harmony.sound.picked", { name: label })}`)} />

        <View style={{ flexDirection: "row", gap: 8 }}>
          <Press
            onPress={listen}
            accessibilityRole="button"
            accessibilityLabel={t("harmony.modes.listenA11y", { mode: modeName })}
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
              {t("harmony.modes.saveVariation")}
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
              {t("harmony.modes.useIn", { section: inSection(sec) })}
            </Text>
          </Press>
        </View>
        {!changed && (
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta }}>
            {idx === home ? t("harmony.modes.isCurrent") : t("harmony.modes.noChange", { mode: modeName })}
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
