/**
 * Builds a tab by tapping the neck: each tap writes a note (a new column, or
 * onto the last one with "Junto"), with an adjustable interval of dashes,
 * bar lines and undo. The live ASCII floats in a PiP card. Every change is
 * saved (debounced) to the Tablature; a new tab is created on its first note.
 * Portrait shows frets 0–6, landscape 0–12.
 */
import { BackButton } from "@/components/ui/back-button";
import { tuningName } from "@/i18n/labels";
import { Fretboard } from "@/components/music/fretboard";
import { CapoPicker } from "@/components/music/part-bar";
import { PipCard } from "@/components/music/pip-card";
import AppModal from "@/components/ui/modal";
import { saveTablature, updatePart, useRealm } from "@/db";
import { getTuning, tuningStringNames } from "@/music/notes";
import { addTabBar, addTabNote, isBar, removeLastTabEvent, type TabData, type TabNote, tabToAscii } from "@/music/tab";
import { useRotateToggle } from "@/hooks/useRotate";
import { colors, fonts } from "@/theme";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import { Press } from "@/components/ui/press";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { capoText, MAX_FRET, tabColors, tabContent } from "./tab-utils";

/** Fretboard draws nothing for a string whose value is not -1 (muted), 0 (open) or a visible fret. */
const NO_NOTE = -2;
/** Columns of ASCII kept in the collapsed live preview. */
const PREVIEW_TAIL = 30;
const SAVE_DELAY = 300;
const MAX_GAP = 8;

export interface TabBuilderProps {
  songId: string;
  partId: string;
  partName: string;
  partColor: string;
  /** Tab being edited; null = new tab, created on its first note. */
  tabId: string | null;
  /** v1 free-text tab: changes go to a new copy, the original text is never overwritten. */
  legacy: boolean;
  initialLabel: string;
  initialData: TabData;
}

export function TabBuilder({ songId, partId, partName, partColor, tabId, legacy, initialLabel, initialData }: TabBuilderProps) {
  const { t } = useTranslation();
  const realm = useRealm();
  const { width, height } = useWindowDimensions();
  const rotate = useRotateToggle();
  const insets = useSafeAreaInsets();
  const landscape = width > height;

  const [data, setData] = useState<TabData>(initialData);
  // Frozen: the route recomputes its default ("Tab 2"…) once this tab exists.
  const [fallbackLabel] = useState(initialLabel);
  const [label, setLabel] = useState(initialLabel);
  const [savedId, setSavedId] = useState<string | null>(legacy ? null : tabId);
  const [dirty, setDirty] = useState(false);
  const [gap, setGap] = useState(2);
  const [stack, setStack] = useState(false);
  const [lastTap, setLastTap] = useState<TabNote | null>(null);
  const [start, setStart] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const [capoOpen, setCapoOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const tuning = getTuning(data.tuningId);
  const names = tuningStringNames(tuning);
  const fretCount = landscape ? 12 : 6;
  const maxStart = MAX_FRET - fretCount + 1;
  const startFret = Math.min(start, maxStart);
  const hasNotes = data.events.some((e) => !isBar(e));

  // ── autosave, debounced; a pending save is flushed when leaving the screen ──
  const pending = useRef<(() => void) | null>(null);
  useEffect(() => {
    pending.current = null;
    if (!dirty) return;
    if (!savedId && data.events.length === 0) return; // create on the first note
    const run = () => {
      pending.current = null;
      const saved = saveTablature(realm, songId, {
        id: savedId ?? undefined,
        label: label.trim() || fallbackLabel,
        content: tabContent(data),
        partId: savedId ? undefined : partId,
        writtenCapo: data.writtenCapo,
        data: JSON.stringify(data),
      });
      setSavedId(saved.id);
      setDirty(false);
    };
    pending.current = run;
    const timer = setTimeout(run, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [data, label, dirty, savedId, realm, songId, partId, fallbackLabel]);
  useEffect(() => {
    const flush = pending;
    return () => flush.current?.();
  }, []);

  function change(next: TabData, tap: TabNote | null) {
    setData(next);
    setLastTap(tap);
    setDirty(true);
  }
  const writeNote = (s: number, f: number) => change(addTabNote(data, { s, f }, { stack, gap }), { s, f });
  const addBar = () => change(addTabBar(data), lastTap);
  const undo = () => change(removeLastTabEvent(data), null);
  const shiftFrets = (d: number) => setStart((v) => Math.max(1, Math.min(maxStart, Math.min(v, maxStart) + d)));

  function onCapoChip() {
    if (hasNotes) {
      Alert.alert(
        capoText(data.writtenCapo, true),
        t("tabTools.builder.capoLocked")
      );
      return;
    }
    setCapoOpen(true);
  }
  function setCapo(k: number) {
    updatePart(realm, partId, { capo: k });
    setData((d) => ({ ...d, writtenCapo: k }));
    setDirty(true);
    setCapoOpen(false);
  }

  // The neck shows the last column written (the most recent note in amber).
  const lastEv = data.events[data.events.length - 1];
  const shown = lastEv && !isBar(lastEv) ? lastEv.notes : [];
  const frets = [0, 1, 2, 3, 4, 5].map((s) => shown.find((n) => n.s === s)?.f ?? NO_NOTE);
  const swipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-24, 24])
    .failOffsetY([-16, 16])
    .onEnd((e) => {
      const steps = Math.max(1, Math.round(Math.abs(e.translationX) / 60));
      shiftFrets(e.translationX < 0 ? steps : -steps);
    });

  const rowHeight = landscape
    ? Math.max(28, Math.min(42, Math.floor((height - insets.top - insets.bottom - 48 - 30) / 6)))
    : 44;

  const neck = (
    <GestureDetector gesture={swipe}>
      <View collapsable={false}>
        <Fretboard
          frets={frets}
          startFret={startFret}
          fretCount={fretCount}
          rowHeight={rowHeight}
          stringNames={names}
          capoLabel={data.writtenCapo > 0 ? t("tabTools.capo.short", { n: data.writtenCapo }) : null}
          markAt={(s, f) => ({ label: String(f), root: lastTap?.s === s && lastTap?.f === f })}
          flash={lastTap && lastTap.f > 0 ? lastTap : null}
          onTapCell={writeNote}
          onTapOpen={(s) => writeNote(s, 0)}
        />
      </View>
    </GestureDetector>
  );

  const fretWindow = (
    <FretWindow
      label={startFret === 1 ? t("tabTools.builder.fretsRange", { count: fretCount }) : t("tabTools.builder.fretsRangeFrom", { from: startFret, to: startFret + fretCount - 1 })}
      onPrev={startFret > 1 ? () => shiftFrets(-1) : undefined}
      onNext={startFret < maxStart ? () => shiftFrets(1) : undefined}
    />
  );

  const nameInput = (
    <TextInput
      value={label}
      onChangeText={(v) => {
        setLabel(v);
        setDirty(true);
      }}
      placeholder={fallbackLabel}
      placeholderTextColor={colors.faint}
      selectionColor={colors.accent}
      maxLength={60}
      returnKeyType="done"
      accessibilityLabel={t("tabTools.builder.nameLabel")}
      style={{
        flex: 1,
        minHeight: 40,
        fontFamily: fonts.uiSemiBold,
        fontSize: landscape ? 16 : 18,
        color: colors.ink,
        paddingVertical: 4,
        paddingHorizontal: 0,
        borderBottomWidth: 1,
        borderBottomColor: colors.borderStrong,
      }}
    />
  );

  const capoChip = (
    <Chip
      label={capoText(data.writtenCapo, true)}
      onPress={onCapoChip}
      accessibilityLabel={t("tabTools.builder.capoChipA11y", { capo: capoText(data.writtenCapo, true), part: partName })}
      active
    />
  );

  const controls = (
    <Controls
      vertical={landscape}
      gap={gap}
      onLess={() => setGap((g) => Math.max(0, g - 1))}
      onMore={() => setGap((g) => Math.min(MAX_GAP, g + 1))}
      stack={stack}
      onStack={() => setStack((v) => !v)}
      onBar={addBar}
      onUndo={undo}
      canUndo={data.events.length > 0}
    />
  );

  const title = t("tabTools.builder.previewTitle", { name: label.trim() || fallbackLabel });
  const legacyNote = legacy && !savedId && (
    <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.amber, paddingHorizontal: 16, paddingBottom: 6 }}>
      {t("tabTools.builder.legacyNote")}
    </Text>
  );

  const capoModal = (
    <AppModal visible={capoOpen} onClose={() => setCapoOpen(false)} title={t("tabTools.builder.capoModalTitle", { part: partName })}>
      <View style={{ gap: 10 }}>
        <CapoPicker value={data.writtenCapo} onChange={setCapo} />
        <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.meta }}>
          {t("tabTools.builder.capoModalHint")}
        </Text>
      </View>
    </AppModal>
  );

  if (landscape) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["left", "right", "bottom"]}>
        <View style={{ flex: 1, paddingHorizontal: 8 }}>
          <View style={{ height: 48, flexDirection: "row", alignItems: "center", gap: 8 }}>
            <BackButton style={{ marginLeft: 0 }} />
            {nameInput}
            {fretWindow}
            {capoChip}
            <Chip label={tuningName(tuning)} />
            <Press
              onPress={() => setPreviewOpen((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={previewOpen ? t("tabTools.builder.previewHide") : t("tabTools.builder.previewShow")}
              style={{
                minHeight: 34,
                paddingHorizontal: 12,
                borderRadius: 17,
                borderWidth: 1,
                borderColor: colors.borderDrag,
                backgroundColor: tabColors.card,
                justifyContent: "center",
              }}
            >
              <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: tabColors.noteAmber }}>{previewOpen ? "TAB ▸" : "◂ TAB"}</Text>
            </Press>
            <Chip
              label={t("tabTools.builder.rotatePortrait")}
              accessibilityLabel={t("tabTools.builder.rotatePortraitA11y")}
              onPress={rotate}
            />
          </View>
          {legacyNote}
          <View style={{ flex: 1, flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>{neck}</View>
            <View style={{ width: 104 }}>{controls}</View>
          </View>
          {previewOpen && <LandscapePreview title={title} lines={tabToAscii(data, names)} onClose={() => setPreviewOpen(false)} />}
        </View>
        {capoModal}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["bottom"]}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 240 }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <BackButton style={{ marginRight: -2 }} />
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: partColor }} />
            <Text numberOfLines={1} style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.meta, letterSpacing: 1, textTransform: "uppercase" }}>
              {t("tabTools.builder.header", { part: partName })}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {nameInput}
            {capoChip}
            <Chip
              label={t("tabTools.builder.rotateLandscape")}
              accessibilityLabel={t("tabTools.builder.rotateLandscapeA11y")}
              onPress={rotate}
            />
          </View>
        </View>
        {legacyNote}
        <View style={{ paddingHorizontal: 12, paddingTop: 4 }}>
          {neck}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 4, gap: 8 }}>
            <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{t("tabTools.builder.swipeHint")}</Text>
            {fretWindow}
          </View>
        </View>
        <View style={{ paddingHorizontal: 12, paddingTop: 12 }}>{controls}</View>
      </ScrollView>

      <PipCard title={title} onExpand={() => setExpanded((v) => !v)}>
        <AsciiLines
          lines={tabToAscii(data, names, expanded ? {} : { tail: PREVIEW_TAIL })}
          scroll={expanded}
          empty={!hasNotes}
          columns={data.events.filter((e) => !isBar(e)).length}
        />
      </PipCard>
      {capoModal}
    </SafeAreaView>
  );
}

// ─── pieces ──────────────────────────────────────────────────────────────────

function Chip({
  label,
  onPress,
  accessibilityLabel,
  active,
}: {
  label: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  active?: boolean;
}) {
  return (
    <Press
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={6}
      style={({ pressed }) => ({
        minHeight: 34,
        paddingHorizontal: 10,
        borderRadius: active ? 17 : 8,
        borderWidth: 1,
        borderColor: active ? colors.borderActive : colors.borderStrong,
        backgroundColor: active ? colors.surfaceActive : colors.surface,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Text numberOfLines={1} style={{ fontFamily: fonts.ui, fontSize: 12, color: active ? colors.ink : colors.ink3 }}>
        {label}
      </Text>
    </Press>
  );
}

function FretWindow({ label, onPrev, onNext }: { label: string; onPrev?: () => void; onNext?: () => void }) {
  const { t } = useTranslation();
  const arrow = (glyph: string, a11y: string, onPress?: () => void) => (
    <Press
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled: !onPress }}
      style={{ width: 40, height: 40, borderRadius: 8, alignItems: "center", justifyContent: "center", opacity: onPress ? 1 : 0.35 }}
    >
      <Text style={{ fontSize: 18, color: colors.ink3 }}>{glyph}</Text>
    </Press>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {arrow("‹", t("tabTools.builder.lowerFrets"), onPrev)}
      <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.meta }}>{label}</Text>
      {arrow("›", t("tabTools.builder.higherFrets"), onNext)}
    </View>
  );
}

const ctl = {
  borderRadius: 10,
  borderWidth: 1,
  borderColor: colors.borderStrong,
  backgroundColor: colors.surface,
  alignItems: "center" as const,
  justifyContent: "center" as const,
};

function Controls({
  vertical,
  gap,
  onLess,
  onMore,
  stack,
  onStack,
  onBar,
  onUndo,
  canUndo,
}: {
  vertical: boolean;
  gap: number;
  onLess: () => void;
  onMore: () => void;
  stack: boolean;
  onStack: () => void;
  onBar: () => void;
  onUndo: () => void;
  canUndo: boolean;
}) {
  const { t } = useTranslation();
  const preview = `5${"-".repeat(gap)}7`;
  const step = (glyph: string, a11y: string, onPress: () => void, disabled: boolean) => (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled }}
      style={[ctl, vertical ? { flex: 1, height: 36 } : { width: 40, height: 44 }, disabled && { opacity: 0.4 }]}
    >
      <Text style={{ fontSize: 16, color: colors.ink3 }}>{glyph}</Text>
    </Press>
  );
  const big = (glyph: string, text: string, onPress: () => void, extra: { a11y: string; on?: boolean; disabled?: boolean; toggle?: boolean }) => (
    <Press
      onPress={onPress}
      disabled={extra.disabled}
      accessibilityRole={extra.toggle ? "togglebutton" : "button"}
      accessibilityLabel={extra.a11y}
      accessibilityState={extra.toggle ? { checked: !!extra.on } : { disabled: !!extra.disabled }}
      style={({ pressed }) => [
        ctl,
        vertical ? { height: 44, flexDirection: "row", gap: 6 } : { flex: 1, height: 56, gap: 2 },
        extra.on && { backgroundColor: tabColors.toggleOnBg, borderColor: colors.borderActive },
        (extra.disabled || pressed) && { opacity: extra.disabled ? 0.4 : 0.75 },
      ]}
    >
      <Text style={{ fontFamily: fonts.mono, fontSize: 14, color: extra.on ? tabColors.noteAmber : colors.ink3 }}>{glyph}</Text>
      <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: extra.on ? tabColors.noteAmber : colors.ink3 }}>{text}</Text>
    </Press>
  );

  const interval = vertical ? (
    <View style={{ padding: 6, borderRadius: 10, borderWidth: 1, borderColor: colors.borderActive, backgroundColor: colors.surfaceAlt, alignItems: "center", gap: 4 }}>
      <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{t("tabTools.builder.interval")}</Text>
      <Text accessibilityLabel={t("tabTools.builder.intervalA11y", { count: gap })} numberOfLines={1} style={{ fontFamily: fonts.mono, fontSize: 12, color: tabColors.noteAmber }}>
        {preview}
      </Text>
      <View style={{ flexDirection: "row", gap: 4, alignSelf: "stretch" }}>
        {step("−", t("tabTools.builder.lessSpace"), onLess, gap <= 0)}
        {step("+", t("tabTools.builder.moreSpace"), onMore, gap >= MAX_GAP)}
      </View>
    </View>
  ) : (
    <View
      style={{
        flex: 1.6,
        paddingVertical: 6,
        paddingRight: 6,
        paddingLeft: 10,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.borderActive,
        backgroundColor: colors.surfaceAlt,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{t("tabTools.builder.interval")}</Text>
        <Text accessibilityLabel={t("tabTools.builder.intervalA11y", { count: gap })} numberOfLines={1} style={{ fontFamily: fonts.mono, fontSize: 12, color: tabColors.noteAmber }}>
          {preview}
        </Text>
      </View>
      {step("−", t("tabTools.builder.lessSpace"), onLess, gap <= 0)}
      {step("+", t("tabTools.builder.moreSpace"), onMore, gap >= MAX_GAP)}
    </View>
  );

  return (
    <View style={vertical ? { gap: 8 } : { flexDirection: "row", gap: 8, alignItems: "stretch" }}>
      {interval}
      {big("≡", t("tabTools.builder.stack"), onStack, { a11y: t("tabTools.builder.stackA11y"), on: stack, toggle: true })}
      {big("|", t("tabTools.builder.bar"), onBar, { a11y: t("tabTools.builder.barA11y") })}
      {big("↶", t("tabTools.builder.undo"), onUndo, { a11y: t("tabTools.builder.undoA11y"), disabled: !canUndo })}
    </View>
  );
}

/** ASCII lines of the live tab; horizontally scrollable (kept at the end) when `scroll`. */
function AsciiLines({ lines, scroll, empty, columns }: { lines: string[]; scroll: boolean; empty: boolean; columns: number }) {
  const { t } = useTranslation();
  const ref = useRef<ScrollView>(null);
  const body = (
    <View accessible accessibilityLabel={empty ? t("tabTools.builder.previewEmptyA11y") : t("tabTools.builder.previewColumnsA11y", { count: columns })}>
      {lines.map((l, i) => (
        <Text key={i} style={{ fontFamily: fonts.mono, fontSize: 13, lineHeight: 19, color: colors.lyric }}>
          {l}
        </Text>
      ))}
    </View>
  );
  return (
    <View>
      {scroll ? (
        <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator onContentSizeChange={() => ref.current?.scrollToEnd({ animated: false })}>
          {body}
        </ScrollView>
      ) : (
        <View style={{ overflow: "hidden" }}>{body}</View>
      )}
      {empty && <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta, paddingTop: 6 }}>{t("tabTools.builder.firstNoteHint")}</Text>}
    </View>
  );
}

/** Landscape: the live tab floats over the controls, opened from the "◂ TAB" button so it never covers the neck by default. */
function LandscapePreview({ title, lines, onClose }: { title: string; lines: string[]; onClose: () => void }) {
  const { t } = useTranslation();
  const ref = useRef<ScrollView>(null);
  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(120)}
      style={{
        position: "absolute",
        right: 8,
        top: 48,
        width: "62%",
        backgroundColor: tabColors.card,
        borderWidth: 1,
        borderColor: colors.borderDrag,
        borderRadius: 16,
        paddingHorizontal: 12,
        paddingTop: 6,
        paddingBottom: 12,
        shadowColor: "#000",
        shadowOpacity: 0.5,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 10 },
        elevation: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 6 }}>
        <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.mono, fontSize: 11, color: colors.meta, letterSpacing: 1 }}>
          {title.toUpperCase()}
        </Text>
        <Press
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("tabTools.builder.minimize")}
          style={{ width: 36, height: 36, borderRadius: 8, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ color: colors.ink3 }}>–</Text>
        </Press>
      </View>
      <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator onContentSizeChange={() => ref.current?.scrollToEnd({ animated: false })}>
        <View>
          {lines.map((l, i) => (
            <Text key={i} style={{ fontFamily: fonts.mono, fontSize: 13, lineHeight: 19, color: colors.lyric }}>
              {l}
            </Text>
          ))}
        </View>
      </ScrollView>
    </Animated.View>
  );
}
