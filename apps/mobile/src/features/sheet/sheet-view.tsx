/**
 * The song Sheet, on screen ("Tela"): colour-coded section cards, chords in
 * blue over the words, a song map to jump between sections, chord diagrams,
 * alternatives marked on the lyrics, auto-scroll.
 *
 * It is also the editor: hold a word, a chord or a section name for actions.
 * Every edit goes through the markup model (music/markup.ts) and is saved
 * back as the song's single lyric document, with Undo.
 */
import { ChordMini } from "@/components/music/chord-mini";
import { ChordPicker } from "@/components/music/chord-picker";
import { AlternativeModal, type AltAnchor, AlternativesPopover } from "@/components/song/alternatives";
import AppModal from "@/components/ui/modal";
import { addChordToPart, LyricAlternative, restoreSheets, saveSheet, type SheetSnapshot, SongPart, startPartSheet, useProfile, useQuery, useRealm } from "@/db";
import { useSongShapes } from "@/hooks/useSongShapes";
import {
  addNote,
  chordsInOrder,
  joinNotes,
  type LineRef,
  type LyricLine,
  moveChord,
  parseSheet,
  plainText,
  rangeToRefs,
  refToOffsets,
  type Section,
  SECTION_TYPES,
  type SectionType,
  serializeSheet,
  setChord,
  setRepeat,
  setSectionType,
  type Sheet,
  splitSectionAt,
  type WordRef,
} from "@/music/markup";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { sectionName, sectionTypeName } from "@/i18n/labels";
import { Fragment, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CollapseContext } from "@/features/song/collapse";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { FadeIn, FadeInDown, FadeOut, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { popIn } from "@/theme/motion";
import { harmonyHref } from "@/features/harmony/use-harmony-section";
import { remainingInStep, usePlayingStep } from "@/features/playback/hooks";
import { sheetSteps, type SheetStepRef } from "@/features/playback/sequence";
import { StrumMarks } from "@/features/playback/strum-marks";
import { StrumSheet, useSongStrum } from "@/features/playback/strum-sheet";
import { patternFor, type StrumMap, type StrumScope } from "@/music/strum";
import { PartBar } from "@/components/music/part-bar";
import { Needle } from "@/features/playback/needle";
import { TransportBar } from "@/features/playback/transport-bar";
import { currentPlaybackId, playSequence, stopPlayback, usePlayback } from "@/media/playback";
import { getTuning } from "@/music/notes";
import { appendChordLine, appendLyricLines, canMoveChordRight, insertSection, moveChordToLineEnd, removeLine, removeSection, setLineEndChord } from "@/music/sheet-edits";
import { ChordLineBuilder } from "./chord-line-builder";
import { scheduleOnRN } from "react-native-worklets";
import { CHORD_COLOR, cycleOf, SECTION_COLOR, sectionTagStyle } from "./sheet-theme";
import { SectionFrame } from "./section-frame";
import { SwipeToDelete } from "./swipe-to-delete";

type Menu =
  | { kind: "word"; ref: WordRef }
  | { kind: "chord"; ref: WordRef; chord: string }
  | { kind: "section"; section: number }
  /** "Add here": text or chords at the end of a section. */
  | { kind: "add"; section: number }
  | null;

interface Selection {
  section: number;
  line: number;
  from: number;
  to: number;
}

interface ResolvedAlt {
  key: string;
  anchor: AltAnchor;
  items: LyricAlternative[];
  refs: WordRef[];
}

export function SheetView({
  songId,
  text,
  sheetPart,
  ghost,
  parts,
  selected,
  onSelectPart,
  bpm,
  bottomInset = 0,
  onEditAsText,
}: {
  songId: string;
  text: string;
  /** The part whose Sheet `text` is. */
  sheetPart: SongPart | null;
  /** The selected part when it has nothing in the Sheet yet; `text` is then the main part's, as a guide. */
  ghost: SongPart | null;
  parts: SongPart[];
  selected: SongPart | null;
  onSelectPart: (id: string) => void;
  bpm: number | null;
  bottomInset?: number;
  onEditAsText: () => void;
}) {
  const { t } = useTranslation();
  const realm = useRealm();
  const { shapeFor } = useSongShapes(songId);
  const sheet = useMemo(() => parseSheet(text), [text]);
  const plain = useMemo(() => plainText(sheet), [sheet]);
  const [chordsOn, setChordsOn] = useState(true);
  const [scale, setScale] = useState(1);
  const [menu, setMenu] = useState<Menu>(null);
  const [picker, setPicker] = useState<WordRef | null>(null);
  // A chord after a line's last word.
  const [endPicker, setEndPicker] = useState<LineRef | null>(null);
  // A new section in a gap between sections (index = where it goes).
  const [gapAt, setGapAt] = useState<number | null>(null);
  const [newSec, setNewSec] = useState<{ at: number; type: SectionType } | null>(null);
  const [newSecText, setNewSecText] = useState("");
  // "Add here" at the end of a section: lyric lines, or a line of chords only.
  const [addTextFor, setAddTextFor] = useState<number | null>(null);
  const [addTextValue, setAddTextValue] = useState("");
  const [chordLineFor, setChordLineFor] = useState<number | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  // The section slid aside, showing its Delete button.
  const [swiped, setSwiped] = useState<number | null>(null);
  const [altModal, setAltModal] = useState<{ anchor: AltAnchor; editing: LyricAlternative | null } | null>(null);
  const [altOpen, setAltOpen] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<WordRef | null>(null);
  const [noteText, setNoteText] = useState("");
  const [newSectionAt, setNewSectionAt] = useState<WordRef | null>(null);
  const [toast, setToast] = useState<{ text: string; undo: SheetSnapshot | null } | null>(null);
  const scrollRef = useRef<Animated.ScrollView>(null);
  const sectionY = useRef<Record<number, number>>({});
  const scrollY = useSharedValue(0);
  // The tools header slides away as the sheet scrolls down, by the same amount,
  // and comes back on any scroll up (always fully shown at the top).
  const headerH = useSharedValue(0);
  // The song header above (tuning, tabs) and these tools slide away together: one shift.
  const collapse = useContext(CollapseContext);
  const ownShift = useSharedValue(0);
  const headerShift = collapse?.shift ?? ownShift;
  const songTop = collapse?.top ?? 0;
  const [toolsHeight, setHeaderHeight] = useState(0);
  const headerHeight = songTop + toolsHeight;
  const headerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -headerShift.value }] }));
  const wordBoxes = useRef<Record<string, { x: number; y: number; w: number; h: number }[]>>({});

  const alternatives = useQuery({ type: LyricAlternative, query: (c) => c.filtered("songId == $0 SORT(createdAt ASC)", songId) }, [songId]);

  // Song chords = the sheet part's set ∪ everything already written on the sheet.
  const sheetChords = useMemo(() => {
    const set: string[] = [];
    sheet.sections.forEach((s) => chordsInOrder(s).forEach((c) => !c.startsWith("*") && !set.includes(c) && set.push(c)));
    sheetPart?.chords.forEach((c) => !set.includes(c) && set.push(c));
    return set;
  }, [sheet, sheetPart?.chords]);

  // Alternatives → word ranges (re-anchored if the lyrics moved).
  const resolvedAlts = useMemo(() => {
    const groups = new Map<string, ResolvedAlt>();
    for (const alt of alternatives) {
      let start = alt.start;
      if (plain.slice(alt.start, alt.end) !== alt.anchorText) {
        const near = findNearest(plain, alt.anchorText, alt.start);
        if (near < 0) continue;
        start = near;
      }
      const end = start + alt.anchorText.length;
      const key = `${start}:${end}`;
      const g = groups.get(key) ?? { key, anchor: { anchorText: alt.anchorText, start, end }, items: [], refs: rangeToRefs(sheet, start, end) };
      g.items.push(alt);
      groups.set(key, g);
    }
    return [...groups.values()];
  }, [alternatives, plain, sheet]);

  const altByWord = useMemo(() => {
    const map = new Map<string, { group: ResolvedAlt; last: boolean }>();
    for (const g of resolvedAlts) g.refs.forEach((r, i) => map.set(`${r.section}-${r.line}-${r.word}`, { group: g, last: i === g.refs.length - 1 }));
    return map;
  }, [resolvedAlts]);

  // Playback: ▶ plays the song (or one section) at its tempo; the needle and
  // the view follow the chord that is sounding.
  const profile = useProfile();
  const { playing: anyPlaying, settings: playSettings } = usePlayback();
  const tuning = getTuning(sheetPart?.tuningId);
  const capo = sheetPart?.capo ?? 0;
  const songBpm = bpm ?? 90;
  const now = usePlayingStep("sheet:*");
  const nowStep = now ? now.playing.steps[now.index] : undefined;
  const nowRef = nowStep?.ref as SheetStepRef | undefined;
  const lineY = useRef<Record<string, number>>({});
  const viewportH = useRef(0);

  const strum = useSongStrum(songId);
  const [strumScope, setStrumScope] = useState<StrumScope | null>(null);

  function playSheet(only?: number, map: StrumMap = strum) {
    const steps = sheetSteps(sheet, playSettings.beatsPerChord, { shapeFor, tuningMidi: tuning.midi, capo }, only, (type) => patternFor(map, type));
    if (!steps.length) {
      setToast({ text: t("playback.noChords"), undo: null });
      return;
    }
    void playSequence({
      id: only === undefined ? "sheet:all" : `sheet:${only}`,
      label: only === undefined ? t("playback.wholeSong") : sectionName(sheet.sections[only]),
      steps,
      bpm: songBpm,
      instrument: profile?.previewSound ?? "acoustic",
    });
  }

  // Section types with chords, in song order: each can have its own strum.
  const strumTypes = useMemo(() => [...new Set(sheet.sections.filter((s) => chordsInOrder(s).length > 0).map((s) => s.type))], [sheet]);
  /** Plays the whole song, or the first section of a type, with `map`'s patterns. */
  function listenStrum(scope: StrumScope, map: StrumMap) {
    playSheet(scope === "all" ? undefined : sheet.sections.findIndex((s) => s.type === scope && chordsInOrder(s).length > 0), map);
  }

  function selectPart(id: string) {
    if (currentPlaybackId()?.startsWith("sheet:")) stopPlayback();
    closePopups();
    setToast(null);
    onSelectPart(id);
  }

  // Leaving the Sheet stops what it started.
  useEffect(
    () => () => {
      if (currentPlaybackId()?.startsWith("sheet:")) stopPlayback();
    },
    [],
  );

  // Keep the line that is playing in view.
  const followKey = nowRef ? `${nowRef.section}-${nowRef.line ?? "h"}` : null;
  useEffect(() => {
    if (!nowRef) return;
    const top = sectionY.current[nowRef.section];
    if (top === undefined) return;
    const y = top + (nowRef.line !== null ? (lineY.current[`${nowRef.section}-${nowRef.line}`] ?? 0) : 0);
    const visTop = scrollY.value + headerHeight;
    const visBottom = scrollY.value + viewportH.current - 230;
    if (y < visTop || y > visBottom) scrollRef.current?.scrollTo({ y: Math.max(0, y - headerHeight - 60), animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followKey]);

  function commit(next: Sheet, message: string) {
    const before = saveSheet(realm, songId, serializeSheet(next), sheetPart?.id);
    setMenu(null);
    setToast({ text: message, undo: before });
  }

  function deleteSection(si: number) {
    const gone = sheet.sections[si];
    setSwiped(null);
    if (!gone) return;
    // What is playing points at sections by position.
    if (currentPlaybackId()?.startsWith("sheet:")) stopPlayback();
    // With nothing left to scroll, a hidden header could not be brought back.
    if (sheet.sections.length === 1) headerShift.value = 0;
    commit(removeSection(sheet, si), t("sheet.toast.sectionDeleted", { name: sectionName(gone) }));
  }

  function undo() {
    if (toast?.undo != null) restoreSheets(realm, songId, toast.undo);
    setToast(null);
  }

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(id);
  }, [toast]);

  const wordText = (ref: WordRef) => {
    const line = sheet.sections[ref.section]?.lines[ref.line];
    return line?.kind === "lyric" ? (line.words[ref.word]?.text ?? "") : "";
  };

  function pickChord(name: string, isNew: boolean) {
    if (endPicker) {
      if (isNew && sheetPart) addChordToPart(realm, sheetPart.id, name);
      commit(setLineEndChord(sheet, endPicker, name), t("sheet.toast.chordAtLineEnd", { chord: name }));
      setEndPicker(null);
      return;
    }
    if (!picker) return;
    if (isNew && sheetPart) addChordToPart(realm, sheetPart.id, name);
    commit(setChord(sheet, picker, name), isNew ? t("sheet.toast.chordAddedToSong", { chord: name }) : t("sheet.toast.chordSet", { chord: name, word: wordText(picker) }));
    setPicker(null);
  }

  function startAlternative(ref: WordRef) {
    setMenu(null);
    setSelection({ section: ref.section, line: ref.line, from: ref.word, to: ref.word });
  }

  function selectionAnchor(sel: Selection): AltAnchor | null {
    const a = refToOffsets(sheet, { section: sel.section, line: sel.line, word: Math.min(sel.from, sel.to) });
    const b = refToOffsets(sheet, { section: sel.section, line: sel.line, word: Math.max(sel.from, sel.to) });
    if (!a || !b) return null;
    const lineStart = plain.lastIndexOf("\n", a.start - 1) + 1;
    return { anchorText: plain.slice(a.start, b.end), start: a.start, end: b.end, before: plain.slice(lineStart, a.start).trim() };
  }

  // Which section owns the open popup (menu, alternatives popover or selection).
  const altGroup = altOpen ? resolvedAlts.find((g) => g.key === altOpen) : undefined;
  const popupSection =
    menu?.kind === "section" || menu?.kind === "add"
      ? menu.section
      : menu
        ? menu.ref.section
        : selection
          ? selection.section
          : altGroup
            ? altGroup.refs[altGroup.refs.length - 1]?.section
            : (swiped ?? undefined);
  const popupOpen = popupSection !== undefined || gapAt !== null;
  function closePopups() {
    setGapAt(null);
    setMenu(null);
    setAltOpen(null);
    setSelection(null);
    setSwiped(null);
  }
  const popupOpenRef = useRef(popupOpen);
  popupOpenRef.current = popupOpen;
  function onDragStart() {
    if (popupOpenRef.current) closePopups();
  }
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
      const dy = y - scrollY.value;
      scrollY.value = y;
      headerShift.value = y <= 0 ? 0 : Math.min(songTop + headerH.value, Math.max(0, headerShift.value + dy));
    },
    onBeginDrag: () => {
      scheduleOnRN(onDragStart);
    },
  });


  const toastView = toast && (
    <Animated.View entering={FadeInDown.duration(180)} exiting={FadeOut.duration(140)} style={{ position: "absolute", left: 16, right: 16, bottom: 82 + bottomInset, minHeight: 48, borderRadius: 14, backgroundColor: "#2c2620", borderWidth: 1, borderColor: "#3a3229", flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 6 }}>
      <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 13, color: colors.ink, paddingVertical: 8 }}>{toast.text}</Text>
      {toast.undo != null && (
        <Pressable onPress={undo} style={{ height: 36, paddingHorizontal: 12, justifyContent: "center" }}>
          <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 13, color: "#f2c06c" }}>{t("sheet.toast.undo")}</Text>
        </Pressable>
      )}
    </Animated.View>
  );

  if (!text.trim()) {
    return (
      <View style={{ flex: 1, padding: 24, paddingTop: songTop + 24, gap: 12, alignItems: "flex-start" }}>
        <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.meta }}>{t("sheet.view.emptyLyrics")}</Text>
        <Pressable onPress={onEditAsText} style={{ borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDashed, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 }}>
          <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.ink3 }}>+ {t("sheet.view.writeLyrics")}</Text>
        </Pressable>
        {/* Deleting the last section lands here: Undo must still be reachable. */}
        {toastView}
      </View>
    );
  }

  const lyricSize = 17 * scale;
  // A block with no [tag] right after one of the same type is the same section's next stanza:
  // drawn in the same card, with the gap between them still tappable.
  const continues = (si: number) => {
    const s = sheet.sections[si];
    return si > 0 && !!s && s.headerless && s.label === null && sheet.sections[si - 1].type === s.type;
  };

  return (
    <View style={{ flex: 1, overflow: "hidden" }}>
      <Animated.View
        onLayout={(e) => {
          headerH.value = e.nativeEvent.layout.height;
          setHeaderHeight(e.nativeEvent.layout.height);
        }}
        style={[{ position: "absolute", top: songTop, left: 0, right: 0, zIndex: 5, backgroundColor: colors.bg }, headerStyle]}
      >
      <View style={{ paddingTop: 10 }}>
        <PartBar songId={songId} parts={parts} selectedId={selected?.id ?? null} onSelect={selectPart} />
      </View>
      {/* toolbar */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 8 }}>
        <SongMap
          sheet={sheet}
          onJump={(i) => {
            const target = sectionY.current[i] ?? 0;
            // Jumping up brings the header back over the top of the sheet.
            const cover = target < scrollY.value ? headerHeight : 0;
            scrollRef.current?.scrollTo({ y: Math.max(0, target - 8 - cover), animated: true });
          }}
        />
        <ToolButton label={t("sheet.toolbar.chords")} active={chordsOn} onPress={() => setChordsOn((v) => !v)} />
        <ToolButton label="A−" onPress={() => setScale((s) => Math.max(0.8, +(s - 0.1).toFixed(2)))} />
        <ToolButton label="A+" onPress={() => setScale((s) => Math.min(1.8, +(s + 0.1).toFixed(2)))} />
      </View>

      {chordsOn && !ghost && sheetChords.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
          {sheetChords.map((name) => {
            const shape = shapeFor(name);
            return (
              <Pressable
                key={name}
                onPress={() => router.push({ pathname: "/chord", params: { name, songId } })}
                style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4, paddingLeft: 6, paddingRight: 8, borderRadius: 9, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface }}
              >
                {shape && <ChordMini shape={shape} fretWidth={6} stringGap={4} dot={5} color={CHORD_COLOR} />}
                <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 12, color: CHORD_COLOR }}>{name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {popupOpen && <OutsideTap onPress={closePopups} />}
      </Animated.View>

      <Animated.ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onLayout={(e) => (viewportH.current = e.nativeEvent.layout.height)}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: headerHeight + 4, paddingBottom: (Object.keys(strum).length ? 170 : 110) + bottomInset }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Tapping anywhere outside an open menu, popover or selection closes it.
            The section that owns the popup is raised above this backdrop. */}
        {popupOpen && (
          <Pressable
            onPress={closePopups}
            accessibilityLabel={t("common.close")}
            style={{ position: "absolute", top: -2000, bottom: -2000, left: -16, right: -16, zIndex: 10 }}
          />
        )}
        {ghost ? (
          <View style={{ marginBottom: 6, padding: 14, gap: 12, borderRadius: 14, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDashed, backgroundColor: colors.surfaceAlt }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 14, lineHeight: 20, color: colors.ink2 }}>{t("sheet.part.emptyTitle", { name: ghost.name })}</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable onPress={() => startPartSheet(realm, ghost.id, "copy")} accessibilityRole="button" style={{ flex: 1.3, minHeight: 44, paddingHorizontal: 8, borderRadius: 12, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 13, textAlign: "center", color: colors.onAccent }}>{t("sheet.part.copy", { name: sheetPart?.name ?? "" })}</Text>
              </Pressable>
              <Pressable onPress={() => startPartSheet(realm, ghost.id, "empty")} accessibilityRole="button" style={{ flex: 1, minHeight: 44, paddingHorizontal: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: fonts.ui, fontSize: 13, textAlign: "center", color: colors.ink3 }}>{t("sheet.part.empty")}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>
            {t("sheet.view.hint")}
          </Text>
        )}
        {sheet.sections.map((section, si) => (
          // Adding or deleting a section starts the rows afresh, so none inherits a slid-away one.
          <Fragment key={`${sheet.sections.length}-${si}`}>
          {ghost && !continues(si) ? (
            <View style={{ height: 14 }} />
          ) : (
          <SectionGap
            disabled={!!ghost}
            open={gapAt === si}
            hint={si === 0}
            frame={continues(si) ? section.type : null}
            onOpen={() => (closePopups(), setGapAt(si))}
            onClose={() => setGapAt(null)}
            onPick={(type) => (setGapAt(null), setNewSecText(""), setNewSec({ at: si, type }))}
          />
          )}
          {/* Until the part is started, the main part's Sheet is only a faded guide. */}
          <View pointerEvents={ghost ? "none" : "auto"} onLayout={(e) => (sectionY.current[si] = e.nativeEvent.layout.y)} style={{ zIndex: popupSection === si ? 30 : 0 }}>
            <SwipeToDelete
              open={swiped === si}
              enabled={!selection && (!popupOpen || swiped === si)}
              label={`${t("sheet.menu.deleteSection")}: ${sectionName(section)}`}
              onOpenChange={(open) => setSwiped(open ? si : null)}
              onDelete={() => deleteSection(si)}
            >
            <SectionCard
              section={section}
              index={si}
              ghost={!!ghost}
              strum={ghost ? null : patternFor(strum, section.type)}
              onStrum={() => (closePopups(), setStrumScope(section.type))}
              chordsOn={chordsOn}
              lyricSize={lyricSize}
              menu={menu}
              selection={selection}
              altByWord={altByWord}
              altOpen={altOpen}
              wordBoxes={wordBoxes}
              lineY={lineY}
              continues={continues(si)}
              continued={continues(si + 1)}
              playing={
                now && nowRef && nowRef.section === si
                  ? { ref: nowRef, chord: nowStep?.chord ?? null, remaining: remainingInStep(now.playing, now.index), key: `${now.playing.id}:${now.playing.startedAt}:${now.index}` }
                  : null
              }
              sectionPlaying={anyPlaying?.id === `sheet:${si}`}
              onPlaySection={() => (anyPlaying?.id === `sheet:${si}` ? stopPlayback() : playSheet(si))}
              onEndChord={(ref) => (closePopups(), setEndPicker(ref))}
              onRemoveLine={(ref) =>
                Alert.alert(t("sheet.chordLine.removeTitle"), undefined, [
                  { text: t("common.cancel"), style: "cancel" },
                  { text: t("common.delete"), style: "destructive", onPress: () => commit(removeLine(sheet, ref), t("sheet.chordLine.removed")) },
                ])
              }
              onMenu={setMenu}
              onAltTap={(key) => setAltOpen((k) => (k === key ? null : key))}
              renderAltPopover={(key) => {
                const g = resolvedAlts.find((x) => x.key === key);
                if (!g) return null;
                return (
                  <AlternativesPopover
                    original={g.anchor.anchorText}
                    items={g.items}
                    onClose={() => setAltOpen(null)}
                    onEdit={(alt) => setAltModal({ anchor: g.anchor, editing: alt })}
                    onAdd={() => setAltModal({ anchor: g.anchor, editing: null })}
                  />
                );
              }}
              onSelectionChange={setSelection}
              onAnalyze={() => router.push(harmonyHref("harmony", songId, si))}
              renderMenu={() => (
                <MenuBody
                  menu={menu}
                  sheet={sheet}
                  wordText={wordText}
                  onClose={() => setMenu(null)}
                  onPickChord={(ref) => (setMenu(null), setPicker(ref))}
                  onAlternative={startAlternative}
                  onNote={(ref) => (setMenu(null), setNoteText(""), setNoteFor(ref))}
                  onNewSection={(ref) => (setMenu(null), setNewSectionAt(ref))}
                  onRepeat={(s) => commit(setRepeat(sheet, s, sheet.sections[s].repeat > 1 ? 1 : 2), sheet.sections[s].repeat > 1 ? t("sheet.toast.repeatRemoved") : t("sheet.toast.repeatAdded"))}
                  onRemoveChord={(ref, chord) => commit(setChord(sheet, ref, null), t("sheet.toast.chordRemoved", { chord }))}
                  onMoveChord={(ref, chord, dir) => {
                    const line = sheet.sections[ref.section].lines[ref.line] as LyricLine;
                    const word = ref.word + dir;
                    if (word < 0 || (dir > 0 && !canMoveChordRight(sheet, ref))) return setMenu(null);
                    // Past the last word (or onto a chord already there): after the line's last word.
                    if (dir > 0 && (word >= line.words.length || !line.words[word].text))
                      return commit(moveChordToLineEnd(sheet, ref), t("sheet.toast.chordAtLineEnd", { chord }));
                    commit(moveChord(sheet, ref, { ...ref, word, at: 0 }), dir > 0 ? t("sheet.toast.chordMovedForward", { chord }) : t("sheet.toast.chordMovedBack", { chord }));
                  }}
                  onEndChord={(ref) => (setMenu(null), setEndPicker(ref))}
                  onAddText={(si) => (setMenu(null), setAddTextValue(""), setAddTextFor(si))}
                  onAddChords={(si) => (setMenu(null), setChordLineFor(si))}
                  onSeeChord={(chord) => (setMenu(null), router.push({ pathname: "/chord", params: { name: chord, songId } }))}
                  onDeleteSection={deleteSection}
                  onSetType={(s, type) => commit(setSectionType(sheet, s, type), t("sheet.toast.sectionTypeChanged", { type: sectionTypeName(type) }))}
                />
              )}
            />
            </SwipeToDelete>
          </View>
          </Fragment>
        ))}
        {!ghost && (
          <SectionGap
            open={gapAt === sheet.sections.length}
            hint
            onOpen={() => (closePopups(), setGapAt(sheet.sections.length))}
            onClose={() => setGapAt(null)}
            onPick={(type) => (setGapAt(null), setNewSecText(""), setNewSec({ at: sheet.sections.length, type }))}
          />
        )}
        {!ghost && (
          <Pressable onPress={onEditAsText} style={{ alignSelf: "flex-start", paddingVertical: 8 }}>
            <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.meta }}>{t("sheet.view.editAsText")} ›</Text>
          </Pressable>
        )}
      </Animated.ScrollView>

      {/* selection callout */}
      {selection && (
        <Animated.View entering={popIn} exiting={FadeOut.duration(120)} style={{ position: "absolute", left: 16, right: 16, bottom: 92 + bottomInset, flexDirection: "row", alignItems: "center", gap: 8, padding: 6, borderRadius: 14, backgroundColor: "#2c2620", borderWidth: 1, borderColor: "#3a3229" }}>
          <Text style={{ flex: 1, paddingLeft: 8, fontFamily: fonts.ui, fontSize: 12, color: colors.ink3 }} numberOfLines={2}>
            {t("sheet.selection.hint")}
          </Text>
          <Pressable onPress={() => setSelection(null)} style={{ height: 40, paddingHorizontal: 12, justifyContent: "center" }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: colors.ink }}>{t("common.cancel")}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              const anchor = selectionAnchor(selection);
              setSelection(null);
              if (anchor) setAltModal({ anchor, editing: null });
            }}
            style={{ height: 40, paddingHorizontal: 14, borderRadius: 10, backgroundColor: "rgba(207,155,63,0.16)", justifyContent: "center" }}
          >
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 14, color: "#f2c06c" }}>{t("sheet.selection.alternative")}</Text>
          </Pressable>
        </Animated.View>
      )}

      {/* transport: play the song / what is playing, tempo, loop */}
      {!selection && !ghost && (
        <>
          <TransportBar
            strumOn={Object.keys(strum).length > 0}
            onStrum={() => (closePopups(), setStrumScope("all"))}
            idPrefix="sheet:"
            idleLabel={t("playback.playAll")}
            songBpm={songBpm}
            onPlay={() => playSheet()}
            bottom={18 + bottomInset}
            labelOf={(ref) => {
              const r = ref as SheetStepRef | undefined;
              return r ? sectionName(sheet.sections[r.section]) : null;
            }}
          />
          {popupOpen && (
            <View style={{ position: "absolute", left: 12, right: 12, bottom: 18 + bottomInset, height: 60 }}>
              <OutsideTap onPress={closePopups} />
            </View>
          )}
        </>
      )}

      {toastView}

      <ChordPicker
        shapeFor={shapeFor}
        visible={picker !== null || endPicker !== null}
        title={endPicker ? t("sheet.picker.endTitle") : picker ? t("sheet.picker.title", { word: wordText(picker) }) : ""}
        songChords={sheetChords}
        capo={sheetPart?.capo ?? 0}
        onPick={pickChord}
        onClose={() => (setPicker(null), setEndPicker(null))}
        onFindOnNeck={() => (setPicker(null), setEndPicker(null), router.push({ pathname: "/chord-finder", params: { songId } }))}
        onOpenLibrary={() => (setPicker(null), setEndPicker(null), router.push("/chords"))}
      />

      <StrumSheet songId={songId} types={strumTypes} scope={strumScope} onScope={setStrumScope} onClose={() => setStrumScope(null)} idPrefix="sheet:" onListen={listenStrum} onStop={stopPlayback} />

      <AlternativeModal songId={songId} anchor={altModal?.anchor ?? null} editing={altModal?.editing ?? null} visible={altModal !== null} onClose={() => setAltModal(null)} />

      <AppModal
        visible={addTextFor !== null}
        onClose={() => setAddTextFor(null)}
        title={addTextFor !== null && sheet.sections[addTextFor] ? t("sheet.add.textTitle", { name: sectionName(sheet.sections[addTextFor]) }) : ""}
      >
        <View style={{ gap: 12 }}>
          <TextInput
            value={addTextValue}
            onChangeText={setAddTextValue}
            autoFocus
            multiline
            placeholder={t("sheet.add.textPlaceholder")}
            placeholderTextColor={colors.faint}
            selectionColor={colors.accent}
            textAlignVertical="top"
            style={{ minHeight: 110, maxHeight: 220, borderRadius: 10, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 12, paddingVertical: 10, color: colors.ink, fontFamily: fonts.ui, fontSize: 15, lineHeight: 22 }}
          />
          <ModalButtons
            onCancel={() => setAddTextFor(null)}
            onOk={() => {
              if (addTextFor !== null && addTextValue.trim()) commit(appendLyricLines(sheet, addTextFor, addTextValue.split("\n")), t("sheet.add.textAdded"));
              setAddTextFor(null);
            }}
          />
        </View>
      </AppModal>

      <ChordLineBuilder
        visible={chordLineFor !== null}
        title={chordLineFor !== null && sheet.sections[chordLineFor] ? t("sheet.chordLine.title", { name: sectionName(sheet.sections[chordLineFor]) }) : ""}
        songChords={sheetChords}
        capo={sheetPart?.capo ?? 0}
        shapeFor={shapeFor}
        onClose={() => setChordLineFor(null)}
        onAdd={(chords) => {
          if (chordLineFor !== null) {
            if (sheetPart) chords.filter((c) => !sheetChords.includes(c)).forEach((c) => addChordToPart(realm, sheetPart.id, c));
            commit(appendChordLine(sheet, chordLineFor, chords), t("sheet.chordLine.added", { chords: chords.join(" ") }));
          }
          setChordLineFor(null);
        }}
      />

      <AppModal
        visible={newSec !== null}
        onClose={() => setNewSec(null)}
        title={newSec ? t("sheet.gap.title", { type: sectionTypeName(newSec.type) }) : ""}
      >
        <View style={{ gap: 12 }}>
          <TextInput
            value={newSecText}
            onChangeText={setNewSecText}
            autoFocus
            multiline
            placeholder={t("sheet.gap.placeholder")}
            placeholderTextColor={colors.faint}
            selectionColor={colors.accent}
            textAlignVertical="top"
            style={{ minHeight: 110, maxHeight: 220, borderRadius: 10, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 12, paddingVertical: 10, color: colors.ink, fontFamily: fonts.ui, fontSize: 15, lineHeight: 22 }}
          />
          <ModalButtons
            onCancel={() => setNewSec(null)}
            onOk={() => {
              if (newSec) {
                const name = sectionTypeName(newSec.type);
                commit(insertSection(sheet, newSec.at, newSec.type, name, newSecText.split("\n")), t("sheet.toast.sectionAdded", { type: name }));
              }
              setNewSec(null);
            }}
          />
        </View>
      </AppModal>

      <AppModal visible={noteFor !== null} onClose={() => setNoteFor(null)} title={t("sheet.note.title", { word: noteFor ? wordText(noteFor) : "" })}>
        <View style={{ gap: 12 }}>
          <TextInput value={noteText} onChangeText={setNoteText} autoFocus placeholder={t("sheet.note.placeholder")} placeholderTextColor={colors.faint} selectionColor={colors.accent} style={{ height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 12, color: colors.ink, fontFamily: fonts.ui, fontSize: 15 }} />
          <ModalButtons
            onCancel={() => setNoteFor(null)}
            onOk={() => {
              if (noteFor && noteText.trim()) commit(addNote(sheet, noteFor, noteText.trim()), t("sheet.toast.noteAdded"));
              setNoteFor(null);
            }}
          />
        </View>
      </AppModal>

      <AppModal visible={newSectionAt !== null} onClose={() => setNewSectionAt(null)} title={t("sheet.newSection.title")}>
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {SECTION_TYPES.map((type) => (
              <Pressable
                key={type}
                onPress={() => {
                  if (newSectionAt) commit(splitSectionAt(sheet, { section: newSectionAt.section, line: newSectionAt.line }, type), t("sheet.toast.newSection", { type: sectionTypeName(type) }));
                  setNewSectionAt(null);
                }}
                style={{ height: 38, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: SECTION_COLOR[type], justifyContent: "center" }}
              >
                <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: colors.ink }}>{sectionTypeName(type)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </AppModal>
    </View>
  );
}

function findNearest(haystack: string, needle: string, around: number): number {
  if (!needle) return -1;
  let best = -1;
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) break;
    if (best < 0 || Math.abs(at - around) < Math.abs(best - around)) best = at;
    from = at + 1;
  }
  return best;
}

function ToolButton({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={active !== undefined ? { selected: active } : undefined}
      style={{ height: 32, minWidth: 36, paddingHorizontal: 9, borderRadius: 8, borderWidth: 1, borderColor: active ? "rgba(143,184,222,0.4)" : colors.borderStrong, backgroundColor: active ? "rgba(143,184,222,0.1)" : colors.surface, alignItems: "center", justifyContent: "center" }}
    >
      <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: active ? CHORD_COLOR : colors.ink3 }}>{label}</Text>
    </Pressable>
  );
}

function SongMap({ sheet, onJump }: { sheet: Sheet; onJump: (section: number) => void }) {
  const { t } = useTranslation();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 3, alignItems: "center" }}>
      {sheet.sections.map((s, i) =>
        s.headerless ? null : (
          <Pressable key={i} onPress={() => onJump(i)} accessibilityLabel={t("sheet.map.goTo", { name: sectionName(s) })} style={{ gap: 3, paddingVertical: 4 }}>
            <View style={{ height: 6, minWidth: 22, borderRadius: 3, backgroundColor: SECTION_COLOR[s.type] }} />
            <Text style={{ fontFamily: fonts.ui, fontSize: 9, color: colors.meta }} numberOfLines={1}>
              {sectionName(s)}
              {s.repeat > 1 ? ` ×${s.repeat}` : ""}
            </Text>
          </Pressable>
        )
      )}
    </ScrollView>
  );
}

function SectionCard({
  section,
  index,
  ghost,
  strum,
  onStrum,
  chordsOn,
  lyricSize,
  menu,
  selection,
  altByWord,
  altOpen,
  wordBoxes,
  onMenu,
  onAltTap,
  renderAltPopover,
  onSelectionChange,
  renderMenu,
  onAnalyze,
  lineY,
  playing,
  sectionPlaying,
  onPlaySection,
  onEndChord,
  onRemoveLine,
  continues,
  continued,
}: {
  section: Section;
  index: number;
  /** Shown as a guide only: chords faded. */
  ghost: boolean;
  /** The strumming pattern it plays with, if any. */
  strum: string | null;
  onStrum: () => void;
  chordsOn: boolean;
  lyricSize: number;
  menu: Menu;
  selection: Selection | null;
  altByWord: Map<string, { group: ResolvedAlt; last: boolean }>;
  altOpen: string | null;
  wordBoxes: React.MutableRefObject<Record<string, { x: number; y: number; w: number; h: number }[]>>;
  onMenu: (m: Menu) => void;
  onAltTap: (key: string) => void;
  renderAltPopover: (key: string) => React.ReactNode;
  onSelectionChange: (s: Selection | null) => void;
  renderMenu: () => React.ReactNode;
  onAnalyze: () => void;
  lineY: React.MutableRefObject<Record<string, number>>;
  /** The step playing in this section, if any (key changes every step). */
  playing: { ref: SheetStepRef; chord: string | null; remaining: number; key: string } | null;
  /** This section was started on its own ▶. */
  sectionPlaying: boolean;
  onPlaySection: () => void;
  /** Long-press on the empty space after a line's last word: put a chord there. */
  onEndChord: (ref: LineRef) => void;
  /** Long-press on a line of chords only: remove it. */
  onRemoveLine: (ref: LineRef) => void;
  /** This block is the next stanza of the section above (drawn as one card with it). */
  continues: boolean;
  /** The block below is the next stanza of this one. */
  continued: boolean;
}) {
  const { t } = useTranslation();
  const color = SECTION_COLOR[section.type];
  const chorus = section.type === "chorus";
  const prog = cycleOf(chordsInOrder(section));
  const sectionMenuOpen = menu?.kind === "section" && menu.section === index;
  const label = section.label === null && section.headerless ? null : sectionName(section);
  const playingChip = playing?.chord ? prog.indexOf(playing.chord) : -1;
  // Pasted text with no [Section] before it: offer to define it right here.
  const unnamed = label === null && section.headerless && section.type === "other";
  const addMenuOpen = menu?.kind === "add" && menu.section === index;
  const empty = !section.lines.some((l) => l.kind !== "blank");

  return (
    <View
      style={{
        paddingTop: continues ? 2 : 12,
        paddingBottom: continued ? 0 : 6,
        paddingLeft: 16,
        paddingRight: 12,
      }}
    >
      <SectionFrame type={section.type} top={!continues} bottom={!continued} color={playing ? colors.accent : undefined} />
      {!continues && (label || unnamed || section.notes.length > 0 || section.repeat > 1 || prog.length > 0) && (
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 6, zIndex: sectionMenuOpen ? 20 : 0 }}>
          {label && (
            <Pressable
              onPress={() => onMenu(sectionMenuOpen ? null : { kind: "section", section: index })}
              onLongPress={() => onMenu({ kind: "section", section: index })}
              style={[{ borderRadius: 5, paddingVertical: 3, paddingHorizontal: 7 }, sectionTagStyle(section.type), sectionMenuOpen && { borderWidth: 1.5, borderStyle: "solid", borderColor: CHORD_COLOR, paddingHorizontal: 7 }]}
            >
              <Text style={{ fontFamily: fonts.uiBold, fontSize: 11, letterSpacing: 1, color: chorus ? colors.onAccent : color }}>{label.toUpperCase()}</Text>
            </Pressable>
          )}
          {unnamed && (
            <Pressable
              onPress={() => onMenu(sectionMenuOpen ? null : { kind: "section", section: index })}
              accessibilityRole="button"
              accessibilityLabel={t("sheet.unnamed.a11y")}
              style={{ borderRadius: 6, paddingVertical: 4, paddingHorizontal: 9, borderWidth: 1, borderStyle: "dashed", borderColor: CHORD_COLOR }}
            >
              <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 11, letterSpacing: 1, color: CHORD_COLOR }}>{t("sheet.unnamed.chip")}</Text>
            </Pressable>
          )}
          {section.repeat > 1 && (
            <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 11, color: colors.onAccent, backgroundColor: colors.ink3, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, overflow: "hidden" }}>×{section.repeat}</Text>
          )}
          {prog.length > 0 && !ghost && (
            <Pressable
              onPress={onPlaySection}
              accessibilityRole="button"
              accessibilityLabel={sectionPlaying ? t("playback.pauseSection", { name: sectionName(section) }) : t("playback.playSection", { name: sectionName(section) })}
              hitSlop={8}
              style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: sectionPlaying ? colors.accent : colors.surfaceActive, borderWidth: sectionPlaying ? 0 : 1, borderColor: colors.borderDrag }}
            >
              <Ionicons name={sectionPlaying ? "pause" : "play"} size={12} color={sectionPlaying ? colors.onAccent : colors.ink2} />
            </Pressable>
          )}
          {strum && prog.length > 0 && (
            <Pressable onPress={onStrum} accessibilityRole="button" accessibilityLabel={t("strum.chipA11y", { name: sectionName(section) })} hitSlop={6} style={{ height: 28, paddingHorizontal: 7, borderRadius: 9, borderWidth: 1, borderColor: colors.borderDrag, justifyContent: "center" }}>
              <StrumMarks pattern={strum} size={11} />
            </Pressable>
          )}
          {playing && <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.accentSoft }}>{t("playback.playingSection")}</Text>}
          {section.notes.length > 0 && (
            <Text style={{ fontFamily: fonts.ui, fontSize: 11, fontStyle: "italic", color: colors.ink3, borderWidth: 1, borderStyle: "dashed", borderColor: "#4a3b2e", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>✎ {joinNotes(section.notes)}</Text>
          )}
          {sectionMenuOpen && <View style={{ position: "absolute", left: -8, top: 30, right: -4 }}>{renderMenu()}</View>}
        </View>
      )}
      {chordsOn && !ghost && prog.length > 0 && !continues && (
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
          {prog.map((c, i) => (
            <Text key={`${c}${i}`} style={[chipStyle, i === playingChip && chipPlaying]}>{c}</Text>
          ))}
          <Text style={{ fontFamily: fonts.ui, fontSize: 10, color: colors.success, marginLeft: 4 }}>⟲ {t("sheet.section.synced")}</Text>
          <Pressable
            onPress={onAnalyze}
            accessibilityRole="button"
            accessibilityLabel={t("sheet.section.xrayOf", { name: sectionName(section) })}
            hitSlop={8}
            style={{ marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: "#4a3b22", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}
          >
            <Ionicons name="pulse" size={11} color="#f2c06c" />
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 10, color: "#f2c06c" }}>{t("sheet.section.xray")}</Text>
          </Pressable>
        </View>
      )}
      {section.lines.map((line, li) => {
        // The blank that ends a stanza is already the gap to the next one in the same card.
        if (line.kind === "blank") return continued && li === section.lines.length - 1 ? null : <View key={li} style={{ height: 8 }} />;
        if (line.kind === "progression") {
          return (
            <Pressable
              key={li}
              onLongPress={() => onRemoveLine({ section: index, line: li })}
              delayLongPress={450}
              onLayout={(e) => (lineY.current[`${index}-${li}`] = e.nativeEvent.layout.y)}
              style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginBottom: 6 }}
            >
              {line.prog.flat().map((tok, ti) => (
                <Text key={ti} style={[chipStyle, ghost && { opacity: 0.45 }, playing?.ref.kind === "prog" && playing.ref.line === li && playing.ref.index === ti && chipPlaying]}>{tok}</Text>
              ))}
            </Pressable>
          );
        }
        const lineKey = `${index}-${li}`;
        // A chord row only where the line has chords, so chordless lyrics stay tight.
        const lineHasChords = line.words.some((w) => w.chords.length > 0);
        const menuHere = (menu?.kind === "word" || menu?.kind === "chord") && menu.ref.section === index && menu.ref.line === li;
        const sel = selection && selection.section === index && selection.line === li ? selection : null;
        const openAlt = line.words
          .map((_, wi) => altByWord.get(`${index}-${li}-${wi}`))
          .find((a) => a && a.last && a.group.key === altOpen);
        const playRef = playing?.ref.kind === "word" && playing.ref.line === li ? playing.ref : null;
        const span = playRef ? needleSpan(line, wordBoxes.current[lineKey] ?? [], playRef) : null;
        return (
          <View
            key={li}
            onLayout={(e) => (lineY.current[lineKey] = e.nativeEvent.layout.y)}
            style={{ marginBottom: 6, zIndex: menuHere ? 20 : 0, borderRadius: 6, backgroundColor: playRef ? "rgba(194,94,68,0.08)" : "transparent" }}
          >
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end" }}>
              {line.words.map((word, wi) => {
                const alt = altByWord.get(`${index}-${li}-${wi}`);
                const inSel = sel && wi >= Math.min(sel.from, sel.to) && wi <= Math.max(sel.from, sel.to);
                const ref: WordRef = { section: index, line: li, word: wi };
                const chordMark = word.chords[0];
                const wordMenu = menu?.kind === "word" && menuHere && menu.ref.word === wi;
                const chordMenu = menu?.kind === "chord" && menuHere && menu.ref.word === wi;
                return (
                  <View
                    key={wi}
                    onLayout={(e) => {
                      const boxes = (wordBoxes.current[lineKey] ??= []);
                      boxes[wi] = { x: e.nativeEvent.layout.x, y: e.nativeEvent.layout.y, w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
                    }}
                    style={{ marginRight: 5 }}
                  >
                    {chordsOn && lineHasChords && (
                      <Pressable
                        onPress={() => (chordMark ? onMenu({ kind: "chord", ref: { ...ref, at: chordMark.at }, chord: chordMark.chord }) : onMenu({ kind: "word", ref }))}
                        onLongPress={() => chordMark && onMenu({ kind: "chord", ref: { ...ref, at: chordMark.at }, chord: chordMark.chord })}
                        hitSlop={{ top: 4, bottom: 2 }}
                        style={{ minHeight: 16, borderRadius: 4, backgroundColor: chordMenu ? "rgba(143,184,222,0.22)" : "transparent" }}
                      >
                        <Text
                          style={[
                            { fontFamily: fonts.monoSemiBold, fontSize: 12 * (lyricSize / 17), color: CHORD_COLOR, opacity: ghost ? 0.45 : 1 },
                            playRef?.word === wi && { color: colors.ink, textShadowColor: CHORD_COLOR, textShadowRadius: 8 },
                          ]}
                        >
                          {chordMark ? (
                            <>
                              <Text style={{ fontFamily: fonts.ui, fontSize: lyricSize, color: "transparent" }}>{word.text.slice(0, chordMark.at)}</Text>
                              {word.chords.map((c) => c.chord).join(" ")}
                            </>
                          ) : (
                            " "
                          )}
                        </Text>
                      </Pressable>
                    )}
                    <Pressable
                      onPress={() => (alt ? onAltTap(alt.group.key) : menu ? onMenu(null) : undefined)}
                      onLongPress={() => onMenu({ kind: "word", ref })}
                      delayLongPress={350}
                      style={{
                        flexDirection: "row",
                        alignItems: "flex-start",
                        borderRadius: 3,
                        backgroundColor: inSel ? "rgba(194,94,68,0.38)" : wordMenu ? "rgba(143,184,222,0.18)" : "transparent",
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: chorus ? fonts.uiSemiBold : fonts.ui,
                          fontSize: lyricSize,
                          lineHeight: lyricSize * 1.3,
                          color: chorus ? colors.ink : colors.lyric,
                          fontStyle: section.type === "bridge" || section.type === "solo" ? "italic" : "normal",
                          textDecorationLine: alt ? "underline" : "none",
                          textDecorationStyle: "dotted",
                          textDecorationColor: colors.amber,
                        }}
                      >
                        {word.text || (chordsOn ? "" : " ")}
                      </Text>
                      {alt?.last && (
                        <Text style={{ marginLeft: 2, marginTop: -2, fontFamily: fonts.monoMedium, fontSize: 9, color: colors.onAccent, backgroundColor: colors.amber, borderRadius: 7, paddingHorizontal: 4, overflow: "hidden" }}>{alt.group.items.length}</Text>
                      )}
                      {word.notes.length > 0 && (
                        <Text style={{ marginLeft: 4, fontFamily: fonts.ui, fontStyle: "italic", fontSize: 11, color: colors.ink3 }}>({word.notes.map((n) => n.text).join(" · ")})</Text>
                      )}
                    </Pressable>
                  </View>
                );
              })}
              {chordsOn && (
                <Pressable
                  onLongPress={() => onEndChord({ section: index, line: li })}
                  delayLongPress={350}
                  accessibilityRole="button"
                  accessibilityLabel={t("sheet.menu.chordAtEnd")}
                  style={{ flexGrow: 1, minWidth: 36, alignSelf: "stretch" }}
                />
              )}
              {sel && <SelectionHandles sel={sel} boxes={wordBoxes.current[lineKey] ?? []} onChange={onSelectionChange} />}
              {span && playing && <Needle key={playing.key} {...span} ms={playing.remaining * 1000} />}
            </View>
            {menuHere && <View style={{ position: "absolute", left: -8, right: -4, top: "100%" }}>{renderMenu()}</View>}
            {openAlt && renderAltPopover(openAlt.group.key)}
          </View>
        );
      })}
      <Pressable
        onPress={() => onMenu(addMenuOpen ? null : { kind: "add", section: index })}
        accessibilityRole="button"
        accessibilityLabel={t("sheet.add.title")}
        style={{
          minHeight: empty ? 44 : continued ? 14 : 26,
          marginTop: 2,
          marginBottom: 4,
          borderRadius: 8,
          borderWidth: addMenuOpen || empty ? 1 : 0,
          borderStyle: "dashed",
          borderColor: addMenuOpen ? colors.accent : colors.borderDashed,
          backgroundColor: addMenuOpen ? "rgba(194,94,68,0.06)" : "transparent",
          justifyContent: "center",
          paddingHorizontal: 10,
        }}
      >
        {empty && !addMenuOpen && <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.faint }}>{t("sheet.add.emptyHint")}</Text>}
      </Pressable>
      {addMenuOpen && <View style={{ marginBottom: 8 }}>{renderMenu()}</View>}
    </View>
  );
}

/** The two teardrop handles of a word-range selection; drag snaps to words. */
function SelectionHandles({
  sel,
  boxes,
  onChange,
}: {
  sel: Selection;
  boxes: { x: number; y: number; w: number; h: number }[];
  onChange: (s: Selection) => void;
}) {
  const lo = Math.min(sel.from, sel.to);
  const hi = Math.max(sel.from, sel.to);
  const a = boxes[lo];
  const b = boxes[hi];
  if (!a || !b) return null;

  const nearest = (x: number, y: number) => {
    let best = 0;
    let dist = Infinity;
    boxes.forEach((bx, i) => {
      if (!bx) return;
      const d = Math.abs(bx.x + bx.w / 2 - x) + Math.abs(bx.y + bx.h / 2 - y) * 2;
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    return best;
  };
  const move = (which: "start" | "end", x: number, y: number) => {
    const i = nearest(x, y);
    if (which === "start") onChange({ ...sel, from: Math.min(i, hi), to: hi });
    else onChange({ ...sel, from: lo, to: Math.max(i, lo) });
  };
  const handle = (which: "start" | "end", bx: { x: number; y: number; w: number; h: number }) => {
    const baseX = which === "start" ? bx.x : bx.x + bx.w;
    const baseY = bx.y + bx.h;
    const pan = Gesture.Pan()
      .minDistance(0)
      .onUpdate((e) => {
        scheduleOnRN(move, which, baseX + e.translationX, baseY - 10 + e.translationY);
      });
    return (
      <GestureDetector key={which} gesture={pan}>
        <View hitSlop={14} style={{ position: "absolute", left: baseX - 9, top: baseY - 2, width: 18, height: 22, alignItems: "center" }}>
          <View style={{ width: 2, height: 8, backgroundColor: colors.highlight }} />
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: colors.highlight, borderTopLeftRadius: which === "end" ? 0 : 7, borderTopRightRadius: which === "start" ? 0 : 7 }} />
        </View>
      </GestureDetector>
    );
  };
  return (
    <>
      {handle("start", a)}
      {handle("end", b)}
    </>
  );
}

function MenuBody({
  menu,
  sheet,
  wordText,
  onClose,
  onPickChord,
  onAlternative,
  onNote,
  onNewSection,
  onRepeat,
  onRemoveChord,
  onMoveChord,
  onEndChord,
  onAddText,
  onAddChords,
  onSeeChord,
  onSetType,
  onDeleteSection,
}: {
  menu: Menu;
  sheet: Sheet;
  wordText: (ref: WordRef) => string;
  onClose: () => void;
  onPickChord: (ref: WordRef) => void;
  onAlternative: (ref: WordRef) => void;
  onNote: (ref: WordRef) => void;
  onNewSection: (ref: WordRef) => void;
  onRepeat: (section: number) => void;
  onRemoveChord: (ref: WordRef, chord: string) => void;
  onMoveChord: (ref: WordRef, chord: string, dir: 1 | -1) => void;
  onEndChord: (ref: LineRef) => void;
  onAddText: (section: number) => void;
  onAddChords: (section: number) => void;
  onSeeChord: (chord: string) => void;
  onSetType: (section: number, type: SectionType) => void;
  onDeleteSection: (section: number) => void;
}) {
  const { t } = useTranslation();
  if (!menu) return null;
  let title = "";
  let items: { g: string; t: string; c?: string; disabled?: boolean; on: () => void }[] = [];
  if (menu.kind === "word") {
    title = `“${wordText(menu.ref)}”`;
    const hasChord = (sheet.sections[menu.ref.section].lines[menu.ref.line] as LyricLine).words[menu.ref.word]?.chords.length > 0;
    items = [
      { g: "♪", t: hasChord ? t("sheet.menu.changeChord") : t("sheet.menu.chord"), on: () => onPickChord(menu.ref) },
      { g: "⇄", t: t("sheet.menu.alternative"), on: () => onAlternative(menu.ref) },
      { g: "✎", t: t("sheet.menu.note"), on: () => onNote(menu.ref) },
      { g: "¶", t: t("sheet.menu.newSection"), on: () => onNewSection(menu.ref) },
      { g: "×2", t: sheet.sections[menu.ref.section].repeat > 1 ? t("sheet.menu.noRepeat") : t("sheet.menu.repeat"), on: () => onRepeat(menu.ref.section) },
    ];
    const line = sheet.sections[menu.ref.section].lines[menu.ref.line] as LyricLine;
    const lastText = line.words.reduce((last, w, i) => (w.text ? i : last), -1);
    if (menu.ref.word === lastText) items.push({ g: "⇥", t: t("sheet.menu.chordAtEnd"), on: () => onEndChord({ section: menu.ref.section, line: menu.ref.line }) });
  } else if (menu.kind === "add") {
    title = t("sheet.add.title");
    items = [
      { g: "✎", t: t("sheet.add.text"), on: () => onAddText(menu.section) },
      { g: "♪", t: t("sheet.add.chords"), on: () => onAddChords(menu.section) },
    ];
  } else if (menu.kind === "chord") {
    title = t("sheet.menu.chordTitle", { chord: menu.chord });
    items = [
      { g: "♪", t: t("sheet.menu.change"), on: () => onPickChord(menu.ref) },
      { g: "◎", t: t("sheet.menu.seeNotes"), on: () => onSeeChord(menu.chord) },
      { g: "←", t: t("sheet.menu.moveLeft"), on: () => onMoveChord(menu.ref, menu.chord, -1) },
      { g: "→", t: t("sheet.menu.moveRight"), disabled: !canMoveChordRight(sheet, menu.ref), on: () => onMoveChord(menu.ref, menu.chord, 1) },
      { g: "✕", t: t("sheet.menu.remove"), c: colors.highlight, on: () => onRemoveChord(menu.ref, menu.chord) },
    ];
  }
  return (
    <Animated.View
      entering={popIn}
      exiting={FadeOut.duration(110)}
      style={{ backgroundColor: "#241e16", borderWidth: 1, borderColor: "#3a3229", borderRadius: 14, padding: 8, shadowColor: "#000", shadowOpacity: 0.6, shadowRadius: 16, shadowOffset: { width: 0, height: 10 }, elevation: 14 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 4, paddingBottom: 8 }}>
        <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{menu.kind === "section" ? (sheet.sections[menu.section]?.headerless && sheet.sections[menu.section]?.type === "other" ? t("sheet.menu.whatSection") : t("sheet.menu.sectionType")) : title}</Text>
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t("common.close")}>
          <Ionicons name="close" size={16} color={colors.meta} />
        </Pressable>
      </View>
      {menu.kind === "section" ? (
        <>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {SECTION_TYPES.map((type) => (
            <Pressable key={type} onPress={() => onSetType(menu.section, type)} style={{ height: 34, paddingHorizontal: 10, borderRadius: 9, borderWidth: 1, borderColor: SECTION_COLOR[type], backgroundColor: sheet.sections[menu.section].type === type ? "rgba(255,255,255,0.08)" : "transparent", justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink }}>{sectionTypeName(type)}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable onPress={() => onDeleteSection(menu.section)} accessibilityRole="button" style={{ marginTop: 8, height: 42, borderTopWidth: 1, borderTopColor: "#3a3229", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 6 }}>
          <Ionicons name="trash-outline" size={15} color={colors.highlight} />
          <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.highlight }}>{t("sheet.menu.deleteSection")}</Text>
        </Pressable>
        </>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {items.map((it) => (
            <Animated.View key={it.t} entering={FadeIn.duration(140)} style={{ width: menu.kind === "add" ? "48.6%" : "31.8%" }}>
              <Pressable onPress={it.on} disabled={it.disabled} accessibilityState={{ disabled: !!it.disabled }} style={{ height: 56, borderRadius: 10, backgroundColor: "#2c2620", alignItems: "center", justifyContent: "center", gap: 3, opacity: it.disabled ? 0.35 : 1 }}>
                <Text style={{ fontFamily: fonts.mono, fontSize: 15, color: "#f2c06c" }}>{it.g}</Text>
                <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: it.c ?? colors.ink }}>{it.t}</Text>
              </Pressable>
            </Animated.View>
          ))}
        </View>
      )}
    </Animated.View>
  );
}

function ModalButtons({ onCancel, onOk }: { onCancel: () => void; onOk: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <Pressable onPress={onCancel} style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontFamily: fonts.ui, fontSize: 15, color: colors.ink3 }}>{t("common.cancel")}</Text>
      </Pressable>
      <Pressable onPress={onOk} style={{ flex: 1, height: 46, borderRadius: 12, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>{t("common.save")}</Text>
      </Pressable>
    </View>
  );
}

const chipStyle = {
  fontFamily: fonts.monoSemiBold,
  fontSize: 11,
  color: CHORD_COLOR,
  paddingHorizontal: 6,
  paddingVertical: 2,
  borderRadius: 6,
  borderWidth: 1,
  borderColor: "rgba(143,184,222,0.28)",
  backgroundColor: "rgba(143,184,222,0.1)",
  overflow: "hidden" as const,
};

/** Catches a tap outside an open Sheet popup (over the toolbar, chord strip or
 *  auto-scroll bar) and closes the popup instead of acting on what is under it. */
function OutsideTap({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return <Pressable onPress={onPress} accessibilityLabel={t("common.close")} style={[StyleSheet.absoluteFill, { zIndex: 20 }]} />;
}

const chipPlaying = { color: colors.bg, backgroundColor: CHORD_COLOR, borderColor: CHORD_COLOR, overflow: "hidden" as const };

/**
 * Where the needle glides during a chord: from the chord's spot on its word to
 * the next chord on the same visual row, or to the end of that row.
 */
function needleSpan(
  line: LyricLine,
  boxes: { x: number; y: number; w: number; h: number }[],
  ref: { word: number; at: number },
): { x0: number; x1: number; y: number; h: number } | null {
  const b = boxes[ref.word];
  if (!b) return null;
  const xAt = (wi: number, at: number) => {
    const bb = boxes[wi];
    const len = line.words[wi]?.text.length ?? 0;
    return bb ? bb.x + (len ? Math.min(1, at / len) * bb.w : 0) : null;
  };
  const x0 = xAt(ref.word, ref.at) ?? b.x;
  let x1: number | null = null;
  for (let wi = ref.word; wi < line.words.length && x1 === null; wi++) {
    const next = [...line.words[wi].chords].sort((a, c) => a.at - c.at).find((c) => wi > ref.word || c.at > ref.at);
    if (!next) continue;
    const bb = boxes[wi];
    x1 = bb && bb.y === b.y ? xAt(wi, next.at) : -1;
  }
  if (x1 === null || x1 < 0) x1 = Math.max(...boxes.filter((bb) => bb && bb.y === b.y).map((bb) => bb.x + bb.w));
  return { x0, x1: Math.max(x0, x1), y: b.y, h: b.h };
}


/**
 * The space before, between and after sections: tap it to add a section there.
 * Open, it shows the section types to choose from.
 */
function SectionGap({
  disabled,
  open,
  hint,
  frame,
  onOpen,
  onClose,
  onPick,
}: {
  disabled?: boolean;
  open: boolean;
  hint: boolean;
  /** Inside a section's card (between two of its stanzas): keep drawing its frame. */
  frame?: SectionType | null;
  onOpen: () => void;
  onClose: () => void;
  onPick: (type: SectionType) => void;
}) {
  const { t } = useTranslation();
  if (open) {
    return (
      <Animated.View entering={popIn} style={{ zIndex: 30, marginVertical: 6, padding: 12, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: colors.accent, backgroundColor: "rgba(194,94,68,0.06)", gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 13, color: colors.accentSoft }}>{t("sheet.gap.here")}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t("common.cancel")}>
            <Ionicons name="close" size={16} color={colors.meta} />
          </Pressable>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {SECTION_TYPES.filter((type) => type !== "other").map((type) => (
            <Pressable key={type} onPress={() => onPick(type)} style={{ height: 34, paddingHorizontal: 11, borderRadius: 9, borderWidth: 1, borderColor: SECTION_COLOR[type], justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink }}>{sectionTypeName(type)}</Text>
            </Pressable>
          ))}
        </View>
      </Animated.View>
    );
  }
  return (
    <Pressable
      onPress={onOpen}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={t("sheet.gap.here")}
      style={{ height: frame ? 18 : 24, flexDirection: "row", alignItems: "center", gap: 8 }}
    >
      {frame && <SectionFrame type={frame} top={false} bottom={false} />}
      {hint && (
        <>
          <View style={{ flex: 1, borderTopWidth: 1, borderStyle: "dashed", borderColor: colors.borderDashed }} />
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.faint }}>{t("sheet.gap.hint")}</Text>
          <View style={{ flex: 1, borderTopWidth: 1, borderStyle: "dashed", borderColor: colors.borderDashed }} />
        </>
      )}
    </Pressable>
  );
}
