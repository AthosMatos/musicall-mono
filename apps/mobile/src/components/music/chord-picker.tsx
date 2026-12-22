/**
 * Bottom sheet for choosing a chord. Shows the song's (part's) chords first;
 * "Todos os acordes" opens the whole library, where picking one also adds it
 * to the song. Tap picks; press-and-hold previews the chord (big diagram with
 * the sounding notes) and letting go only closes the preview.
 */
import { ChordMini } from "@/components/music/chord-mini";
import { Fretboard } from "@/components/music/fretboard";
import { type LibraryChord, useChordLibrary } from "@/hooks/useChordLibrary";
import { parseChord } from "@/music/chords";
import { spell } from "@/music/notes";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useModalKeyboard } from "@/hooks/useModalKeyboard";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeOut, useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { popIn, sheetIn } from "@/theme/motion";

const STANDARD = [4, 9, 2, 7, 11, 4];
const STRING_NAMES = ["E", "A", "D", "G", "B", "e"];

export function ChordPicker({
  visible,
  title,
  songChords,
  capo = 0,
  onPick,
  onClose,
  onFindOnNeck,
  onOpenLibrary,
  initialMode,
  shapeFor,
  top,
  footer,
  hint,
  filterPlaceholder,
  onSubmitQuery,
}: {
  visible: boolean;
  title: string;
  /** Chord names already in the song/part. */
  songChords: string[];
  /** Which list opens first; defaults to the song's chords when it has any. */
  initialMode?: "song" | "all";
  capo?: number;
  onPick: (name: string, isNewToSong: boolean) => void;
  onClose: () => void;
  onFindOnNeck?: () => void;
  onOpenLibrary?: () => void;
  /**
   * The voicing to draw for a chord — pass `useSongShapes(songId).shapeFor`
   * so the minis (and the press-and-hold preview) show the song's chosen
   * shapes. Defaults to the library's first voicing.
   */
  shapeFor?: (name: string) => LibraryChord | null;
  /** Shown between the title and the filter (e.g. the chords picked so far). */
  top?: ReactNode;
  /** Replaces the "don't know / library" row. */
  footer?: ReactNode;
  /** Replaces the "tap to pick · hold to preview" line. */
  hint?: string;
  filterPlaceholder?: string;
  /**
   * Called when the filter is submitted (or its add button tapped once it holds
   * several words, e.g. "Am F C G"). Return true to clear the field.
   */
  onSubmitQuery?: (query: string) => boolean;
}) {
  const { t } = useTranslation();
  const lib = useChordLibrary();
  const [query, setQuery] = useState("");
  // Rise above the keyboard and get shorter, so the filter field and the first
  // rows of chords stay visible while typing.
  const keyboard = useModalKeyboard(visible);
  const insets = useSafeAreaInsets();
  const { overlap, windowHeight } = keyboard;
  const sheetKeyboardStyle = useAnimatedStyle(() => {
    // The sheet reaches the screen bottom; its padding clears the home indicator /
    // navigation bar, which the keyboard covers once it is up.
    const paddingBottom = 16 + Math.max(0, insets.bottom - overlap.value);
    if (windowHeight.value === 0) return { bottom: overlap.value, paddingBottom };
    return {
      bottom: overlap.value,
      paddingBottom,
      maxHeight: Math.min(windowHeight.value * 0.78, windowHeight.value - overlap.value - insets.top - 12),
    };
  });
  const [mode, setMode] = useState<"song" | "all">("song");
  const [peek, setPeek] = useState<LibraryChord | null>(null);

  useEffect(() => {
    if (visible) {
      setQuery("");
      setMode(initialMode ?? (songChords.length ? "song" : "all"));
      setPeek(null);
    }
  }, [visible, songChords.length, initialMode]);

  const items = useMemo(() => {
    // Typing a whole line ("Am F C") filters by the chord being typed.
    const q = (onSubmitQuery ? (query.trim().split(/[\s,|;-]+/).pop() ?? "") : query.trim()).toLowerCase();
    const match = (name: string) => !q || name.toLowerCase().startsWith(q);
    // Items keep the song's spelling even when the voicing was filed under an enharmonic name.
    const shapeOf = (name: string): LibraryChord | null => {
      const shape = shapeFor ? shapeFor(name) : lib.byName(name);
      return shape && shape.name !== name ? { ...shape, name } : shape;
    };
    if (mode === "song") {
      return songChords
        .filter(match)
        .map((name) => shapeOf(name) ?? ({ name, frets: [-1, -1, -1, -1, -1, -1], baseFret: 1, builtIn: false } as LibraryChord));
    }
    const seen = new Set<string>();
    return lib.all
      .filter((c) => match(c.name) && !seen.has(c.name) && seen.add(c.name))
      .slice(0, 60)
      .map((c) => (shapeFor ? (shapeOf(c.name) ?? c) : c));
  }, [mode, query, songChords, lib, shapeFor, onSubmitQuery]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={keyboard.onWindowLayout} />
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(10,8,5,0.55)" }} accessibilityLabel={t("chordTools.picker.close")} />
      <Animated.View
        entering={sheetIn}
        style={[{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          maxHeight: "78%",
          backgroundColor: colors.surfaceAlt,
          borderTopWidth: 1,
          borderTopColor: colors.borderStrong,
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          paddingHorizontal: 16,
          paddingTop: 10,
          gap: 12,
        }, sheetKeyboardStyle]}
      >
        <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderDrag }} />
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={{ flex: 1, fontFamily: fonts.uiSemiBold, fontSize: 16, color: colors.ink }} numberOfLines={1}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t("chordTools.picker.close")}>
            <Ionicons name="close" size={20} color={colors.meta} />
          </Pressable>
        </View>
        {top}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 46, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.bg }}>
          <Text style={{ fontFamily: fonts.mono, color: colors.meta }}>♪</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={filterPlaceholder ?? t("chordTools.picker.filter")}
            placeholderTextColor={colors.faint}
            autoCapitalize="characters"
            autoCorrect={false}
            selectionColor={colors.accent}
            onSubmitEditing={onSubmitQuery ? () => onSubmitQuery(query) && setQuery("") : undefined}
            submitBehavior={onSubmitQuery ? "submit" : undefined}
            returnKeyType={onSubmitQuery ? "done" : undefined}
            style={{ flex: 1, color: colors.ink, fontFamily: fonts.mono, fontSize: 17 }}
          />
          {onSubmitQuery && query.trim().includes(" ") && (
            <Pressable onPress={() => onSubmitQuery(query) && setQuery("")} hitSlop={8} accessibilityLabel={t("sheet.chordLine.addTyped")}>
              <Ionicons name="add-circle" size={22} color={colors.accentSoft} />
            </Pressable>
          )}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 11, color: colors.meta, lineHeight: 15 }}>
            {mode === "song" ? t("chordTools.picker.songChords", { count: songChords.length }) : t("chordTools.picker.allChordsHeader")}
            {"\n"}{hint ?? t("chordTools.picker.tapHold")}
          </Text>
          <Pressable
            onPress={() => setMode((m) => (m === "song" ? "all" : "song"))}
            style={{ height: 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: "#4a3b22", justifyContent: "center" }}
          >
            <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: "#f2c06c" }}>
              {mode === "song" ? t("chordTools.picker.toggleAll") : t("chordTools.picker.toggleSong")}
            </Text>
          </Pressable>
        </View>
        <ScrollView style={{ maxHeight: 260 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {items.length === 0 && (
            <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.meta, paddingVertical: 10 }}>
              {mode === "song" ? t("chordTools.picker.emptySong") : t("chordTools.picker.emptyAll")}
            </Text>
          )}
          {items.map((c) => {
            const inSong = songChords.includes(c.name);
            return (
              <Pressable
                key={c.name}
                onPress={() => onPick(c.name, !inSong)}
                onLongPress={() => setPeek(c)}
                onPressOut={() => setPeek(null)}
                delayLongPress={320}
                accessibilityLabel={t("chordTools.picker.chordLabel", { name: c.name })}
                accessibilityHint={t("chordTools.picker.chordHint")}
                style={{
                  width: "31.5%",
                  height: 52,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: inSong ? colors.borderStrong : "#4a3b22",
                  backgroundColor: inSong ? colors.surface : "rgba(207,155,63,0.08)",
                }}
              >
                <View style={{ transform: [{ scale: 0.8 }] }}>
                  <ChordMini shape={c} />
                </View>
                <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 14, color: colors.ink }}>
                  {inSong ? c.name : `+${c.name}`}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {footer}
        {!footer && (onFindOnNeck || onOpenLibrary) && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            {onFindOnNeck && (
              <Pressable onPress={onFindOnNeck} style={{ flex: 1, height: 44, borderRadius: 11, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>{t("chordTools.picker.dontKnow")}</Text>
              </Pressable>
            )}
            {onOpenLibrary && (
              <Pressable onPress={onOpenLibrary} style={{ width: 110, height: 44, borderRadius: 11, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>{t("chordTools.picker.library")}</Text>
              </Pressable>
            )}
          </View>
        )}
      </Animated.View>
      {peek && <ChordPeek chord={peek} capo={capo} />}
    </Modal>
  );
}

/** Floating preview of a chord: big diagram with sounding notes. */
export function ChordPeek({ chord, capo = 0 }: { chord: LibraryChord; capo?: number }) {
  const { t } = useTranslation();
  const parsed = parseChord(chord.name);
  const root = parsed?.root ?? -1;
  const fretted = chord.frets.filter((f) => f > 0);
  const max = fretted.length ? Math.max(...fretted) : 0;
  const start = max > 4 ? chord.baseFret : 1;
  const notes: string[] = [];
  chord.frets.forEach((f, s) => {
    const eff = chord.barre && f >= 0 && s >= chord.barre.from && f < chord.barre.fret ? chord.barre.fret : f;
    if (eff < 0) return;
    const n = spell((STANDARD[s] + capo + eff) % 12, false);
    if (!notes.includes(n)) notes.push(n);
  });
  const sounds = capo && parsed ? `${spell((root + capo) % 12, false)}${chord.name.slice(chord.name.match(/^[A-G][#b]?/)?.[0].length ?? 1)}` : null;
  return (
    <Animated.View
      pointerEvents="none"
      entering={popIn}
      exiting={FadeOut.duration(100)}
      style={{
        position: "absolute",
        left: 20,
        right: 20,
        top: "16%",
        backgroundColor: "#241e16",
        borderWidth: 1,
        borderColor: "#4a3b22",
        borderRadius: 18,
        padding: 14,
        shadowColor: "#000",
        shadowOpacity: 0.7,
        shadowRadius: 22,
        elevation: 16,
      }}
    >
      <Animated.View entering={FadeIn.duration(120)} style={{ flexDirection: "row", alignItems: "baseline", gap: 10, paddingBottom: 10 }}>
        <Text style={{ fontFamily: fonts.uiBold, fontSize: 30, color: colors.ink }}>{chord.name}</Text>
        <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: "#f2c06c" }}>
          {sounds ? t("chordTools.picker.peekCapo", { capo, sounds }) : capo ? "" : t("chordTools.picker.peekNoCapo")}
        </Text>
      </Animated.View>
      <Fretboard
        frets={chord.frets}
        barre={chord.barre ?? null}
        startFret={start}
        fretCount={4}
        rowHeight={30}
        stringNames={STRING_NAMES}
        markAt={(s, f) => {
          const pc = (STANDARD[s] + capo + f) % 12;
          return { label: spell(pc, false), root: pc === (root + capo) % 12 };
        }}
      />
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 8 }}>
        <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.meta }}>
          {start > 1 ? t("chordTools.picker.peekFrom", { n: start }) : t("chordTools.picker.peekOpen")}
        </Text>
        <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: "#f2c06c" }}>{notes.join(" · ")}</Text>
      </View>
      <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta, textAlign: "center", paddingTop: 8 }}>
        {t("chordTools.picker.peekRelease")}
      </Text>
    </Animated.View>
  );
}
