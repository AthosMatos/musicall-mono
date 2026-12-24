/**
 * The song's "Cifra" tab: per part (Base, Solo, …) the capo, tuning, chord set
 * and progressions. The Base part (`isSheet`) is synced with the Sheet: its
 * progressions are generated from the chords written over the lyrics, and
 * changing a chord here rewrites it in that section of the Sheet.
 */
import { ChordMini } from "@/components/music/chord-mini";
import { ChordPicker } from "@/components/music/chord-picker";
import { CapoPicker, PartBar } from "@/components/music/part-bar";
import AppModal from "@/components/ui/modal";
import { MonoEditorModal } from "@/components/ui/mono-editor-modal";
import { addChordToPart, ChordChart, removeChordFromPart, saveChordChart, saveSheet, Song, SongPart, updatePart, useObject, useProfile, useQuery, useRealm } from "@/db";
import { remainingInStep, usePlayingStep } from "@/features/playback/hooks";
import { Needle } from "@/features/playback/needle";
import { progSteps, sheetSteps, type SheetStepRef, type Voicing } from "@/features/playback/sequence";
import { TransportBar } from "@/features/playback/transport-bar";
import { useCollapse } from "@/features/song/collapse";
import Animated from "react-native-reanimated";
import { currentPlaybackId, type PlayStep, playSequence, stopPlayback, usePlayback } from "@/media/playback";
import { useSongShapes } from "@/hooks/useSongShapes";
import { usePartSheet } from "@/hooks/useSongParts";
import { StrumSheet, useSongStrum } from "@/features/playback/strum-sheet";
import { patternFor, type StrumMap, type StrumScope } from "@/music/strum";
import { sectionName, sectionTypeName } from "@/i18n/labels";
import { chordsInOrder, parseSheet, replaceChordInSection, type SectionType, serializeSheet } from "@/music/markup";
import { getTuning, TUNINGS } from "@/music/notes";
import { deriveProgression } from "@/music/progression";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { CHORD_COLOR, SECTION_COLOR } from "../sheet/sheet-theme";

interface StoredProgression {
  section: string;
  chords: string[];
}

type PickTarget =
  | { kind: "add" }
  | { kind: "sheet-replace"; section: number; from: string }
  | { kind: "stored-add"; index: number }
  | { kind: "stored-replace"; index: number; at: number };

export function ChordsPanel({ songId }: { songId: string }) {
  const { t } = useTranslation();
  const realm = useRealm();
  const { shapeFor } = useSongShapes(songId);
  const { text: sheetText, started, parts, selected, select } = usePartSheet(songId);
  const strum = useSongStrum(songId);
  const [strumScope, setStrumScope] = useState<StrumScope | null>(null);
  const sheet = useMemo(() => parseSheet(sheetText), [sheetText]);
  const [pick, setPick] = useState<PickTarget | null>(null);
  const [capoOpen, setCapoOpen] = useState(false);
  const [tuningOpen, setTuningOpen] = useState(false);
  const [newProgOpen, setNewProgOpen] = useState(false);
  const [legacyOpen, setLegacyOpen] = useState(false);
  const legacy = useQuery({ type: ChordChart, query: (c) => c.filtered("songId == $0 SORT(createdAt ASC)", songId) }, [songId]);
  const song = useObject(Song, songId);
  const profile = useProfile();
  const { playing: anyPlaying, settings: playSettings } = usePlayback();
  const now = usePlayingStep("cifra:*");
  const collapse = useCollapse();

  // Leaving the Cifra stops what it started.
  useEffect(
    () => () => {
      if (currentPlaybackId()?.startsWith("cifra:")) stopPlayback();
    },
    [],
  );

  const part = selected;
  // Its chords come from the Sheet: the main part, or a part started there.
  const isSheet = !!part && started;

  // Sheet progressions: one per section that has chords.
  const sheetProgs = useMemo(
    () =>
      sheet.sections
        .map((s, i) => ({ index: i, name: sectionName(s), type: s.type, chords: deriveProgression(chordsInOrder(s)), headerless: s.headerless }))
        .filter((p) => p.chords.length > 0),
    [sheet]
  );
  const stored = useMemo<StoredProgression[]>(() => {
    try {
      const v = JSON.parse(part?.progressions ?? "[]");
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }, [part?.progressions]);

  const partChords = useMemo(() => {
    const list: string[] = [];
    const add = (c: string) => c && !c.startsWith("*") && !list.includes(c) && list.push(c);
    if (isSheet) sheetProgs.forEach((p) => p.chords.forEach(add));
    stored.forEach((p) => p.chords.forEach(add));
    part?.chords.forEach(add);
    return list;
  }, [isSheet, sheetProgs, stored, part?.chords]);

  if (!part) return <View style={{ flex: 1 }} />;
  const tuning = getTuning(part.tuningId);
  const songBpm = song?.bpm ?? 90;
  const voicing: Voicing = { shapeFor, tuningMidi: tuning.midi, capo: part.capo };
  const play = (id: string, label: string, steps: PlayStep[]) =>
    steps.length ? void playSequence({ id, label, steps, bpm: songBpm, instrument: profile?.previewSound ?? "acoustic" }) : undefined;
  const toggleRow = (key: string, name: string, chords: string[], type: SectionType = "other") =>
    anyPlaying?.id === `cifra:row:${key}` ? stopPlayback() : play(`cifra:row:${key}`, name, progSteps(chords, playSettings.beatsPerChord, voicing, patternFor(strum, type)));
  const strumTypes = isSheet ? [...new Set(sheetProgs.map((p) => p.type))] : [];
  const playAll = (map: StrumMap = strum) =>
    isSheet
      ? play("cifra:all", t("playback.wholeSong"), sheetSteps(sheet, playSettings.beatsPerChord, voicing, undefined, (type) => patternFor(map, type)))
      : play(
          "cifra:all",
          t("playback.wholeSong"),
          stored.flatMap((p, i) => progSteps(p.chords, playSettings.beatsPerChord, voicing, patternFor(map, "other")).map((st) => ({ ...st, ref: { row: `p${i}`, chip: st.ref as number } }))),
        );
  /** Plays the song, or the first section of a type, with `map`'s patterns. */
  function listenStrum(scope: StrumScope, map: StrumMap) {
    const row = scope === "all" ? undefined : sheetProgs.find((p) => p.type === scope);
    if (!row) return playAll(map);
    play(`cifra:row:s${row.index}`, row.name, progSteps(row.chords, playSettings.beatsPerChord, voicing, patternFor(map, row.type)));
  }
  const nowStep = now ? now.playing.steps[now.index] : null;
  // Which row and chip are sounding (row key: s<section> for the Sheet's, p<i> for stored ones).
  const rowPlaying = (key: string, chords: string[]): { chip: number; key: string; remaining: number } | null => {
    if (!now || !nowStep) return null;
    const stepKey = `${now.playing.id}:${now.playing.startedAt}:${now.index}`;
    const remaining = remainingInStep(now.playing, now.index);
    if (now.playing.id === `cifra:row:${key}`) return { chip: nowStep.ref as number, key: stepKey, remaining };
    if (now.playing.id !== "cifra:all") return null;
    const ref = nowStep.ref as SheetStepRef | { row: string; chip: number };
    if ("row" in ref) return ref.row === key ? { chip: ref.chip, key: stepKey, remaining } : null;
    return key === `s${ref.section}` && nowStep.chord ? { chip: chords.indexOf(nowStep.chord), key: stepKey, remaining } : null;
  };
  const playingSection = now?.playing.id === "cifra:all" && nowStep && !("row" in (nowStep.ref as object)) ? (nowStep.ref as SheetStepRef).section : -1;
  const tuningName = t(`chordTools.tuning.${tuning.id}`);

  function saveStored(next: StoredProgression[]) {
    if (part) updatePart(realm, part.id, { progressions: JSON.stringify(next) });
  }

  function onPick(name: string) {
    if (!part || !pick) return;
    addChordToPart(realm, part.id, name);
    if (pick.kind === "sheet-replace") {
      const next = replaceChordInSection(sheet, pick.section, pick.from, name);
      saveSheet(realm, songId, serializeSheet(next), part.id);
    } else if (pick.kind === "stored-add") {
      saveStored(stored.map((p, i) => (i === pick.index ? { ...p, chords: [...p.chords, name] } : p)));
    } else if (pick.kind === "stored-replace") {
      saveStored(stored.map((p, i) => (i === pick.index ? { ...p, chords: p.chords.map((c, j) => (j === pick.at ? name : c)) } : p)));
    }
    setPick(null);
  }

  const arrangement = sheet.sections.filter((s) => !s.headerless);

  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView onScroll={collapse.onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: collapse.paddingTop, paddingBottom: Object.keys(strum).length ? 170 : 110, gap: 20 }}>
        {/* part, capo and tuning scroll with the page (the song header above slides away) */}
        <View style={{ marginHorizontal: -16, marginBottom: -20 }}>
      <View style={{ paddingTop: 10 }}>
        <PartBar songId={songId} parts={parts} selectedId={part.id} onSelect={select} />
      </View>
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, flexWrap: "wrap" }}>
        <Chip
          label={part.capo ? t("chordTools.panel.capoChip", { n: part.capo }) : t("chordTools.panel.noCapoChip")}
          active={part.capo > 0}
          onPress={() => setCapoOpen((v) => !v)}
        />
        <Chip label={`${tuningName} · ${tuning.strings.join("")} ▾`} onPress={() => setTuningOpen(true)} />
      </View>
      {capoOpen && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 6 }}>
          <Text style={small}>{t("chordTools.panel.capoHint")}</Text>
          <CapoPicker value={part.capo} onChange={(k) => updatePart(realm, part.id, { capo: k })} />
        </View>
      )}

        </View>

        {/* chord set */}
        <View>
          <View style={{ flexDirection: "row", alignItems: "center", paddingBottom: 10 }}>
            <Text style={[label, { flex: 1 }]}>{t("chordTools.panel.chordsHeader", { name: part.name.toUpperCase() })}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {partChords.length === 0 && <Text style={[small, { alignSelf: "center", paddingRight: 6 }]}>{t("chordTools.panel.noChords")}</Text>}
            {partChords.map((name) => {
              const shape = shapeFor(name);
              const onSheet = isSheet && sheetProgs.some((p) => p.chords.includes(name));
              return (
                <Pressable
                  key={name}
                  onPress={() => router.push({ pathname: "/chord", params: { name, songId, part: part.id } })}
                  onLongPress={() =>
                    onSheet
                      ? Alert.alert(name, t("chordTools.panel.onSheetTitle"))
                      : Alert.alert(name, t("chordTools.panel.removeChordTitle"), [
                          { text: t("common.cancel"), style: "cancel" },
                          { text: t("chordTools.panel.removeChord"), style: "destructive", onPress: () => removeChordFromPart(realm, part.id, name) },
                        ])
                  }
                  style={{ width: 58, paddingVertical: 10, alignItems: "center", gap: 6, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
                >
                  <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 13, color: colors.ink }}>{name}</Text>
                  {shape ? <ChordMini shape={shape} /> : <View style={{ height: 26 }} />}
                </Pressable>
              );
            })}
            <Pressable onPress={() => setPick({ kind: "add" })} accessibilityLabel={t("chordTools.panel.addChord")} style={{ width: 58, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDrag, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 22, color: colors.ink3 }}>+</Text>
            </Pressable>
          </ScrollView>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
            <LinkButton label={t("chordTools.panel.findOnNeck")} onPress={() => router.push({ pathname: "/chord-finder", params: { songId, part: part.id } })} />
            <LinkButton label={t("chordTools.panel.library")} onPress={() => router.push("/chords")} />
          </View>
        </View>

        {/* progressions */}
        <View>
          <Text style={[label, { paddingBottom: 4 }]}>{t("chordTools.panel.progressionsHeader", { name: part.name.toUpperCase() })}</Text>
          {isSheet ? (
            <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.success, paddingBottom: 10, lineHeight: 15 }}>
              {t("chordTools.panel.generated")}
            </Text>
          ) : (
            <View style={{ height: 8 }} />
          )}
          <View style={{ gap: 8 }}>
            {isSheet &&
              (sheetProgs.length === 0 ? (
                <Text style={small}>{t("chordTools.panel.emptySheetProgs")}</Text>
              ) : (
                sheetProgs.map((p) => (
                  <ProgressionRow
                    key={p.index}
                    name={p.name}
                    color={SECTION_COLOR[p.type]}
                    chords={p.chords}
                    playing={rowPlaying(`s${p.index}`, p.chords)}
                    rowPlaying={anyPlaying?.id === `cifra:row:s${p.index}`}
                    onPlay={() => toggleRow(`s${p.index}`, p.name, p.chords, p.type)}
                    onChordPress={(c) => setPick({ kind: "sheet-replace", section: p.index, from: c })}
                    onAnalyze={() => router.push({ pathname: "/song/[id]/harmony", params: { id: songId, section: String(p.index) } })}
                  />
                ))
              ))}
            {/* Progressions typed for the part stay, also once it has its own Sheet. */}
            {!part.isSheet &&
              stored.map((p, i) => (
                <ProgressionRow
                  key={i}
                  name={p.section}
                  color={colors.ink3}
                  chords={p.chords}
                  playing={rowPlaying(`p${i}`, p.chords)}
                  rowPlaying={anyPlaying?.id === `cifra:row:p${i}`}
                  onPlay={() => toggleRow(`p${i}`, p.section, p.chords)}
                  onChordPress={(c) => {
                    const at = p.chords.indexOf(c);
                    Alert.alert(c, undefined, [
                      { text: t("common.cancel"), style: "cancel" },
                      { text: t("chordTools.panel.replace"), onPress: () => setPick({ kind: "stored-replace", index: i, at }) },
                      { text: t("chordTools.panel.remove"), style: "destructive", onPress: () => saveStored(stored.map((x, j) => (j === i ? { ...x, chords: x.chords.filter((_, k) => k !== at) } : x))) },
                    ]);
                  }}
                  onAdd={() => setPick({ kind: "stored-add", index: i })}
                  onDelete={() =>
                    Alert.alert(t("chordTools.panel.deleteProgTitle", { name: p.section }), undefined, [
                      { text: t("common.cancel"), style: "cancel" },
                      { text: t("common.delete"), style: "destructive", onPress: () => saveStored(stored.filter((_, j) => j !== i)) },
                    ])
                  }
                />
              ))}
            {!part.isSheet && (
              <Pressable onPress={() => setNewProgOpen(true)} style={{ height: 40, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDrag, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>{t("chordTools.panel.newProgButton")}</Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* arrangement (song structure, shared by all parts) */}
        {arrangement.length > 0 && (
          <View>
            <Text style={[label, { paddingBottom: 10 }]}>{t("chordTools.panel.arrangementHeader")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong }}>
              {arrangement.map((s, i) => (
                <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text
                    style={{
                      fontFamily: fonts.ui,
                      fontSize: 13,
                      color: colors.ink,
                      paddingVertical: 5,
                      paddingHorizontal: 10,
                      borderRadius: 8,
                      backgroundColor: playingSection >= 0 && sheet.sections[playingSection] === s ? "rgba(194,94,68,0.28)" : colors.surfaceActive,
                      borderLeftWidth: 3,
                      borderLeftColor: SECTION_COLOR[s.type],
                      overflow: "hidden",
                    }}
                  >
                    {sectionName(s)}
                    {s.repeat > 1 ? ` ×${s.repeat}` : ""}
                  </Text>
                  {i < arrangement.length - 1 && <Text style={{ color: colors.meta, fontSize: 12 }}>→</Text>}
                </View>
              ))}
            </View>
            <Text style={[small, { paddingTop: 6 }]}>{t("chordTools.panel.arrangementHint")}</Text>
          </View>
        )}

        {/* v1 free-text charts are kept and editable */}
        {legacy.length > 0 && (
          <View>
            <Text style={[label, { paddingBottom: 8 }]}>{t("chordTools.panel.legacyHeader")}</Text>
            <Pressable onPress={() => setLegacyOpen(true)} style={{ padding: 12, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong }}>
              <Text style={{ fontFamily: fonts.mono, fontSize: 12, lineHeight: 20, color: colors.lyric }} numberOfLines={12}>
                {legacy[0].content}
              </Text>
            </Pressable>
          </View>
        )}
      </Animated.ScrollView>

      <TransportBar idPrefix="cifra:" idleLabel={t("playback.playAll")} songBpm={songBpm} onPlay={() => playAll()} bottom={14} strumOn={Object.keys(strum).length > 0} onStrum={() => setStrumScope("all")} />
      <StrumSheet songId={songId} types={strumTypes} scope={strumScope} onScope={setStrumScope} onClose={() => setStrumScope(null)} idPrefix="cifra:" onListen={listenStrum} onStop={stopPlayback} />

      <ChordPicker
        shapeFor={shapeFor}
        visible={pick !== null}
        title={pick?.kind === "sheet-replace" ? t("chordTools.panel.replaceInSection", { chord: pick.from }) : t("chordTools.panel.addChordTitle", { name: part.name })}
        songChords={partChords}
        // Adding to the chord set: the part's own chords are already on screen.
        initialMode={pick?.kind === "add" ? "all" : undefined}
        capo={part.capo}
        onPick={onPick}
        onClose={() => setPick(null)}
        onFindOnNeck={() => (setPick(null), router.push({ pathname: "/chord-finder", params: { songId, part: part.id } }))}
        onOpenLibrary={() => (setPick(null), router.push("/chords"))}
      />

      <TuningModal visible={tuningOpen} part={part} onClose={() => setTuningOpen(false)} />

      <AppModal visible={newProgOpen} onClose={() => setNewProgOpen(false)} title={t("chordTools.panel.newProgTitle", { name: part.name })}>
        <View style={{ gap: 12 }}>
          <Text style={small}>{t("chordTools.panel.newProgWhich")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {[...new Set([...arrangement.map((s) => sectionName(s)), ...(["intro", "verse", "chorus", "bridge", "solo", "outro"] as const).map((ty) => sectionTypeName(ty))])].map((n) => (
              <Pressable
                key={n}
                onPress={() => {
                  saveStored([...stored, { section: n, chords: [] }]);
                  setNewProgOpen(false);
                  setPick({ kind: "stored-add", index: stored.length });
                }}
                style={{ height: 36, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong, justifyContent: "center" }}
              >
                <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: colors.ink }}>{n}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </AppModal>

      <MonoEditorModal
        visible={legacyOpen}
        title={t("chordTools.panel.legacyTitle")}
        placeholder=""
        initialValue={legacy[0]?.content ?? ""}
        onClose={() => setLegacyOpen(false)}
        onSave={(content) => {
          if (legacy[0]) saveChordChart(realm, songId, { id: legacy[0].id, label: legacy[0].label, content });
          setLegacyOpen(false);
        }}
      />
    </View>
  );
}

function ProgressionRow({
  name,
  color,
  chords,
  playing,
  rowPlaying,
  onPlay,
  onChordPress,
  onAnalyze,
  onAdd,
  onDelete,
}: {
  name: string;
  color: string;
  chords: string[];
  /** The chip sounding now in this row, if any (key changes every step). */
  playing: { chip: number; key: string; remaining: number } | null;
  /** This row was started on its own ▶. */
  rowPlaying: boolean;
  onPlay: () => void;
  onChordPress: (chord: string) => void;
  onAnalyze?: () => void;
  onAdd?: () => void;
  onDelete?: () => void;
}) {
  const { t } = useTranslation();
  const chips = useRef<{ x: number; y: number; w: number; h: number }[]>([]);
  const box = playing ? chips.current[playing.chip] : undefined;
  return (
    <Pressable
      onLongPress={onDelete}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        padding: 10,
        borderRadius: 12,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: playing ? colors.accent : colors.border,
        boxShadow: playing ? [{ offsetX: 0, offsetY: 0, blurRadius: 16, spreadDistance: 0, color: "rgba(242,88,49,0.16)", inset: true }] : undefined,
      }}
    >
      <Pressable
        onPress={onPlay}
        accessibilityRole="button"
        accessibilityLabel={rowPlaying ? t("playback.pauseSection", { name }) : t("playback.playSection", { name })}
        hitSlop={6}
        style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: rowPlaying ? colors.accent : colors.surfaceActive, borderWidth: rowPlaying ? 0 : 1, borderColor: colors.borderDrag }}
      >
        <Ionicons name={rowPlaying ? "pause" : "play"} size={12} color={rowPlaying ? colors.onAccent : colors.ink2} />
      </Pressable>
      <Text style={{ width: 58, fontFamily: fonts.uiSemiBold, fontSize: 13, color }} numberOfLines={1}>{name}</Text>
      <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {chords.map((c, i) => {
          const on = playing?.chip === i;
          return (
            <Pressable
              key={`${c}${i}`}
              onPress={() => onChordPress(c)}
              onLayout={(e) => (chips.current[i] = { x: e.nativeEvent.layout.x, y: e.nativeEvent.layout.y, w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
              style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, backgroundColor: on ? CHORD_COLOR : colors.surfaceAlt, borderWidth: 1, borderColor: on ? CHORD_COLOR : "#3a3229" }}
            >
              <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 13, color: on ? colors.bg : CHORD_COLOR }}>{c}</Text>
            </Pressable>
          );
        })}
        {playing && box && <Needle key={playing.key} x0={box.x} x1={box.x + box.w} y={box.y} h={box.h} ms={playing.remaining * 1000} />}
        {onAdd && (
          <Pressable onPress={onAdd} style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDrag }}>
            <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 13, color: colors.ink3 }}>+</Text>
          </Pressable>
        )}
      </View>
      {onAnalyze && (
        <Pressable onPress={onAnalyze} accessibilityLabel={t("chordTools.panel.analyzeLabel", { name })} style={{ height: 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: "#4a3b22", justifyContent: "center" }}>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: "#f2c06c" }}>{t("chordTools.panel.analyze")}</Text>
        </Pressable>
      )}
    </Pressable>
  );
}

function TuningModal({ visible, part, onClose }: { visible: boolean; part: SongPart; onClose: () => void }) {
  const { t } = useTranslation();
  const realm = useRealm();
  return (
    <AppModal visible={visible} onClose={onClose} title={t("chordTools.panel.tuningTitle", { name: part.name })}>
      <View style={{ gap: 8 }}>
        {TUNINGS.map((tn) => {
          const on = tn.id === part.tuningId;
          return (
            <Pressable
              key={tn.id}
              onPress={() => {
                updatePart(realm, part.id, { tuningId: tn.id });
                onClose();
              }}
              style={{ flexDirection: "row", alignItems: "center", height: 46, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: on ? colors.accent : colors.borderStrong, backgroundColor: on ? colors.surfaceActive : "transparent" }}
            >
              <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 15, color: colors.ink }}>{t(`chordTools.tuning.${tn.id}`)}</Text>
              <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.meta }}>{tn.strings.join(" ")}</Text>
            </Pressable>
          );
        })}
      </View>
    </AppModal>
  );
}

function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: active ? colors.accent : colors.borderStrong, backgroundColor: active ? "rgba(194,94,68,0.16)" : colors.surface, justifyContent: "center" }}>
      <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: active ? "#f0b9a6" : colors.ink3 }}>{label}</Text>
    </Pressable>
  );
}

function LinkButton({ label: text, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1, height: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>{text}</Text>
    </Pressable>
  );
}

const label = { fontFamily: fonts.mono, fontSize: 11, color: colors.meta, letterSpacing: 1 };
const small = { fontFamily: fonts.ui, fontSize: 12, color: colors.meta, lineHeight: 17 };
