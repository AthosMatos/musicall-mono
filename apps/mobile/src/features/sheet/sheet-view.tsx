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
import { addChordToPart, LyricAlternative, saveSheet, SongPart, useQuery, useRealm } from "@/db";
import { useChordLibrary } from "@/hooks/useChordLibrary";
import {
  addNote,
  chordsInOrder,
  joinNotes,
  type LyricLine,
  moveChord,
  parseSheet,
  plainText,
  rangeToRefs,
  refToOffsets,
  type Section,
  SECTION_TYPES,
  sectionTypeLabel,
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
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { FadeIn, FadeInDown, FadeOut } from "react-native-reanimated";
import { popIn } from "@/theme/motion";
import { harmonyHref } from "@/features/harmony/use-harmony-section";
import { scheduleOnRN } from "react-native-worklets";
import { CHORD_COLOR, cycleOf, SECTION_COLOR } from "./sheet-theme";

type Menu =
  | { kind: "word"; ref: WordRef }
  | { kind: "chord"; ref: WordRef; chord: string }
  | { kind: "section"; section: number }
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
  bpm,
  bottomInset = 0,
  onEditAsText,
}: {
  songId: string;
  text: string;
  sheetPart: SongPart | null;
  bpm: number | null;
  bottomInset?: number;
  onEditAsText: () => void;
}) {
  const realm = useRealm();
  const lib = useChordLibrary();
  const sheet = useMemo(() => parseSheet(text), [text]);
  const plain = useMemo(() => plainText(sheet), [sheet]);
  const [chordsOn, setChordsOn] = useState(true);
  const [scale, setScale] = useState(1);
  const [menu, setMenu] = useState<Menu>(null);
  const [picker, setPicker] = useState<WordRef | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [altModal, setAltModal] = useState<{ anchor: AltAnchor; editing: LyricAlternative | null } | null>(null);
  const [altOpen, setAltOpen] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<WordRef | null>(null);
  const [noteText, setNoteText] = useState("");
  const [newSectionAt, setNewSectionAt] = useState<WordRef | null>(null);
  const [toast, setToast] = useState<{ text: string; undo: string | null } | null>(null);
  const [scrolling, setScrolling] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const sectionY = useRef<Record<number, number>>({});
  const scrollY = useRef(0);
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

  // Auto-scroll: speed follows the BPM (≈ one line every two beats).
  useEffect(() => {
    if (!scrolling) return;
    const pxPerSec = ((bpm ?? 90) / 60) * 14 * scale;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      scrollY.current += (pxPerSec * (now - last)) / 1000;
      last = now;
      scrollRef.current?.scrollTo({ y: scrollY.current, animated: false });
    }, 33);
    return () => clearInterval(id);
  }, [scrolling, bpm, scale]);

  function commit(next: Sheet, message: string) {
    const before = text;
    saveSheet(realm, songId, serializeSheet(next));
    setMenu(null);
    setToast({ text: message, undo: before });
  }

  function undo() {
    if (toast?.undo != null) saveSheet(realm, songId, toast.undo);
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
    if (!picker) return;
    if (isNew && sheetPart) addChordToPart(realm, sheetPart.id, name);
    commit(setChord(sheet, picker, name), isNew ? `${name} entrou nos acordes da música e na progressão` : `Acorde ${name} em “${wordText(picker)}”`);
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
    menu?.kind === "section"
      ? menu.section
      : menu
        ? menu.ref.section
        : selection
          ? selection.section
          : altGroup
            ? altGroup.refs[altGroup.refs.length - 1]?.section
            : undefined;
  const popupOpen = popupSection !== undefined;
  function closePopups() {
    setMenu(null);
    setAltOpen(null);
    setSelection(null);
  }

  if (!text.trim()) {
    return (
      <View style={{ padding: 24, gap: 12, alignItems: "flex-start" }}>
        <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.meta }}>Ainda não há letra.</Text>
        <Pressable onPress={onEditAsText} style={{ borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDashed, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 }}>
          <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.ink3 }}>+ escrever ou colar a letra</Text>
        </Pressable>
      </View>
    );
  }

  const lyricSize = 17 * scale;

  return (
    <View style={{ flex: 1 }}>
      <View>
      {/* toolbar */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 8 }}>
        <SongMap sheet={sheet} onJump={(i) => scrollRef.current?.scrollTo({ y: Math.max(0, (sectionY.current[i] ?? 0) - 8), animated: true })} />
        <ToolButton label="Acordes" active={chordsOn} onPress={() => setChordsOn((v) => !v)} />
        <ToolButton label="A−" onPress={() => setScale((s) => Math.max(0.8, +(s - 0.1).toFixed(2)))} />
        <ToolButton label="A+" onPress={() => setScale((s) => Math.min(1.8, +(s + 0.1).toFixed(2)))} />
      </View>

      {chordsOn && sheetChords.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
          {sheetChords.map((name) => {
            const shape = lib.byName(name);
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
      </View>

      <ScrollView
        ref={scrollRef}
        onScroll={(e) => (scrollY.current = e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={32}
        onScrollBeginDrag={() => {
          setScrolling(false);
          if (popupOpen) closePopups();
        }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 110 + bottomInset, gap: 10 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Tapping anywhere outside an open menu, popover or selection closes it.
            The section that owns the popup is raised above this backdrop. */}
        {popupOpen && (
          <Pressable
            onPress={closePopups}
            accessibilityLabel="Fechar"
            style={{ position: "absolute", top: -2000, bottom: -2000, left: -16, right: -16, zIndex: 10 }}
          />
        )}
        <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>
          Segure numa palavra, acorde ou nome de seção para editar.
        </Text>
        {sheet.sections.map((section, si) => (
          <View key={si} onLayout={(e) => (sectionY.current[si] = e.nativeEvent.layout.y)} style={{ zIndex: popupSection === si ? 30 : 0 }}>
            <SectionCard
              section={section}
              index={si}
              chordsOn={chordsOn}
              lyricSize={lyricSize}
              menu={menu}
              selection={selection}
              altByWord={altByWord}
              altOpen={altOpen}
              wordBoxes={wordBoxes}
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
                  onRepeat={(s) => commit(setRepeat(sheet, s, sheet.sections[s].repeat > 1 ? 1 : 2), sheet.sections[s].repeat > 1 ? "Repetição removida" : "Seção marcada para repetir ×2")}
                  onRemoveChord={(ref, chord) => commit(setChord(sheet, ref, null), `Acorde ${chord} removido`)}
                  onMoveChord={(ref, chord, dir) => {
                    const line = sheet.sections[ref.section].lines[ref.line] as LyricLine;
                    const word = ref.word + dir;
                    if (word < 0 || word >= line.words.length) return setMenu(null);
                    commit(moveChord(sheet, ref, { ...ref, word, at: 0 }), `${chord} movido uma palavra ${dir > 0 ? "para a frente" : "para trás"}`);
                  }}
                  onSeeChord={(chord) => (setMenu(null), router.push({ pathname: "/chord", params: { name: chord, songId } }))}
                  onSetType={(s, type) => commit(setSectionType(sheet, s, type), `Seção agora é ${sectionTypeLabel(type)}`)}
                />
              )}
            />
          </View>
        ))}
        <Pressable onPress={onEditAsText} style={{ alignSelf: "flex-start", paddingVertical: 8 }}>
          <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.meta }}>editar como texto (colar letra inteira) ›</Text>
        </Pressable>
      </ScrollView>

      {/* selection callout */}
      {selection && (
        <Animated.View entering={popIn} exiting={FadeOut.duration(120)} style={{ position: "absolute", left: 16, right: 16, bottom: 92 + bottomInset, flexDirection: "row", alignItems: "center", gap: 8, padding: 6, borderRadius: 14, backgroundColor: "#2c2620", borderWidth: 1, borderColor: "#3a3229" }}>
          <Text style={{ flex: 1, paddingLeft: 8, fontFamily: fonts.ui, fontSize: 12, color: colors.ink3 }} numberOfLines={2}>
            Arraste as alças para ajustar o trecho
          </Text>
          <Pressable onPress={() => setSelection(null)} style={{ height: 40, paddingHorizontal: 12, justifyContent: "center" }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: colors.ink }}>Cancelar</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              const anchor = selectionAnchor(selection);
              setSelection(null);
              if (anchor) setAltModal({ anchor, editing: null });
            }}
            style={{ height: 40, paddingHorizontal: 14, borderRadius: 10, backgroundColor: "rgba(207,155,63,0.16)", justifyContent: "center" }}
          >
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 14, color: "#f2c06c" }}>Alternativa</Text>
          </Pressable>
        </Animated.View>
      )}

      {/* auto-scroll bar */}
      {!selection && (
        <View style={{ position: "absolute", left: 12, right: 12, bottom: 18 + bottomInset, height: 54, borderRadius: 27, backgroundColor: "#241e16", borderWidth: 1, borderColor: colors.borderDrag, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 6, paddingRight: 12 }}>
          <Pressable
            onPress={() => setScrolling((v) => !v)}
            accessibilityLabel={scrolling ? "Pausar rolagem" : "Rolagem automática"}
            style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name={scrolling ? "pause" : "play"} size={18} color={colors.onAccent} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 13, color: colors.ink }}>Rolagem automática</Text>
            <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>segue {bpm ?? 90} BPM</Text>
          </View>
          {popupOpen && <OutsideTap onPress={closePopups} />}
        </View>
      )}

      {toast && (
        <Animated.View entering={FadeInDown.duration(180)} exiting={FadeOut.duration(140)} style={{ position: "absolute", left: 16, right: 16, bottom: 82 + bottomInset, minHeight: 48, borderRadius: 14, backgroundColor: "#2c2620", borderWidth: 1, borderColor: "#3a3229", flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 6 }}>
          <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 13, color: colors.ink, paddingVertical: 8 }}>{toast.text}</Text>
          {toast.undo != null && (
            <Pressable onPress={undo} style={{ height: 36, paddingHorizontal: 12, justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 13, color: "#f2c06c" }}>Desfazer</Text>
            </Pressable>
          )}
        </Animated.View>
      )}

      <ChordPicker
        visible={picker !== null}
        title={picker ? `Acorde sobre “${wordText(picker)}”` : ""}
        songChords={sheetChords}
        capo={sheetPart?.capo ?? 0}
        onPick={pickChord}
        onClose={() => setPicker(null)}
        onFindOnNeck={() => (setPicker(null), router.push({ pathname: "/chord-finder", params: { songId } }))}
        onOpenLibrary={() => (setPicker(null), router.push("/chords"))}
      />

      <AlternativeModal songId={songId} anchor={altModal?.anchor ?? null} editing={altModal?.editing ?? null} visible={altModal !== null} onClose={() => setAltModal(null)} />

      <AppModal visible={noteFor !== null} onClose={() => setNoteFor(null)} title={`Nota em “${noteFor ? wordText(noteFor) : ""}”`}>
        <View style={{ gap: 12 }}>
          <TextInput value={noteText} onChangeText={setNoteText} autoFocus placeholder="ex.: mais suave, pausa, dedilhado" placeholderTextColor={colors.faint} selectionColor={colors.accent} style={{ height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 12, color: colors.ink, fontFamily: fonts.ui, fontSize: 15 }} />
          <ModalButtons
            onCancel={() => setNoteFor(null)}
            onOk={() => {
              if (noteFor && noteText.trim()) commit(addNote(sheet, noteFor, noteText.trim()), "Nota adicionada");
              setNoteFor(null);
            }}
          />
        </View>
      </AppModal>

      <AppModal visible={newSectionAt !== null} onClose={() => setNewSectionAt(null)} title="Nova seção a partir desta linha">
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {SECTION_TYPES.map((type) => (
              <Pressable
                key={type}
                onPress={() => {
                  if (newSectionAt) commit(splitSectionAt(sheet, { section: newSectionAt.section, line: newSectionAt.line }, type), `Nova seção: ${sectionTypeLabel(type)}`);
                  setNewSectionAt(null);
                }}
                style={{ height: 38, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: SECTION_COLOR[type], justifyContent: "center" }}
              >
                <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: colors.ink }}>{sectionTypeLabel(type)}</Text>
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
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 3, alignItems: "center" }}>
      {sheet.sections.map((s, i) =>
        s.headerless ? null : (
          <Pressable key={i} onPress={() => onJump(i)} accessibilityLabel={`Ir para ${s.label ?? sectionTypeLabel(s.type)}`} style={{ gap: 3, paddingVertical: 4 }}>
            <View style={{ height: 6, minWidth: 22, borderRadius: 3, backgroundColor: SECTION_COLOR[s.type] }} />
            <Text style={{ fontFamily: fonts.ui, fontSize: 9, color: colors.meta }} numberOfLines={1}>
              {s.label ?? sectionTypeLabel(s.type)}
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
}: {
  section: Section;
  index: number;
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
}) {
  const color = SECTION_COLOR[section.type];
  const chorus = section.type === "chorus";
  const prog = cycleOf(chordsInOrder(section));
  const sectionMenuOpen = menu?.kind === "section" && menu.section === index;
  const label = section.label ?? (section.headerless ? null : sectionTypeLabel(section.type));

  return (
    <View
      style={{
        paddingTop: 12,
        paddingBottom: 6,
        paddingLeft: 16,
        paddingRight: 12,
        borderRadius: 12,
        backgroundColor: chorus ? "rgba(207,155,63,0.09)" : "rgba(255,255,255,0.025)",
        borderWidth: 1,
        borderColor: chorus ? "#4a3b22" : colors.borderStrong,
      }}
    >
      <View style={{ position: "absolute", left: 0, top: 10, bottom: 10, width: chorus ? 5 : 4, borderRadius: 3, backgroundColor: color }} />
      {(label || section.notes.length > 0 || section.repeat > 1) && (
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 6, zIndex: sectionMenuOpen ? 20 : 0 }}>
          {label && (
            <Pressable
              onPress={() => onMenu(sectionMenuOpen ? null : { kind: "section", section: index })}
              onLongPress={() => onMenu({ kind: "section", section: index })}
              style={{ borderRadius: 5, paddingVertical: 3, paddingHorizontal: 7, backgroundColor: chorus ? color : "transparent", borderWidth: sectionMenuOpen ? 1.5 : 0, borderColor: CHORD_COLOR }}
            >
              <Text style={{ fontFamily: fonts.uiBold, fontSize: 11, letterSpacing: 1, color: chorus ? colors.onAccent : color }}>{label.toUpperCase()}</Text>
            </Pressable>
          )}
          {section.repeat > 1 && (
            <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 11, color: colors.onAccent, backgroundColor: colors.ink3, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, overflow: "hidden" }}>×{section.repeat}</Text>
          )}
          {section.notes.length > 0 && (
            <Text style={{ fontFamily: fonts.ui, fontSize: 11, fontStyle: "italic", color: colors.ink3, borderWidth: 1, borderStyle: "dashed", borderColor: "#4a3b2e", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>✎ {joinNotes(section.notes)}</Text>
          )}
          {sectionMenuOpen && <View style={{ position: "absolute", left: -8, top: 30, right: -4 }}>{renderMenu()}</View>}
        </View>
      )}
      {chordsOn && prog.length > 0 && (
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4, marginBottom: 8 }}>
          {prog.map((c, i) => (
            <Text key={`${c}${i}`} style={chipStyle}>{c}</Text>
          ))}
          <Text style={{ fontFamily: fonts.ui, fontSize: 10, color: colors.success, marginLeft: 4 }}>⟲ sincronizada com a Cifra</Text>
          <Pressable
            onPress={onAnalyze}
            accessibilityRole="button"
            accessibilityLabel={`Raio-X de ${section.label ?? sectionTypeLabel(section.type)}`}
            hitSlop={8}
            style={{ marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: "#4a3b22", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}
          >
            <Ionicons name="pulse" size={11} color="#f2c06c" />
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 10, color: "#f2c06c" }}>Raio-X</Text>
          </Pressable>
        </View>
      )}
      {section.lines.map((line, li) => {
        if (line.kind === "blank") return <View key={li} style={{ height: 8 }} />;
        if (line.kind === "progression") {
          return (
            <View key={li} style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
              {line.prog.flat().map((tok, ti) => (
                <Text key={ti} style={chipStyle}>{tok}</Text>
              ))}
            </View>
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
        return (
          <View key={li} style={{ marginBottom: 6, zIndex: menuHere ? 20 : 0 }}>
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
                        <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 12 * (lyricSize / 17), color: CHORD_COLOR }}>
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
              {sel && <SelectionHandles sel={sel} boxes={wordBoxes.current[lineKey] ?? []} onChange={onSelectionChange} />}
            </View>
            {menuHere && <View style={{ position: "absolute", left: -8, right: -4, top: "100%" }}>{renderMenu()}</View>}
            {openAlt && renderAltPopover(openAlt.group.key)}
          </View>
        );
      })}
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
  onSeeChord,
  onSetType,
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
  onSeeChord: (chord: string) => void;
  onSetType: (section: number, type: SectionType) => void;
}) {
  if (!menu) return null;
  let title = "";
  let items: { g: string; t: string; c?: string; on: () => void }[] = [];
  if (menu.kind === "word") {
    title = `“${wordText(menu.ref)}”`;
    const hasChord = (sheet.sections[menu.ref.section].lines[menu.ref.line] as LyricLine).words[menu.ref.word]?.chords.length > 0;
    items = [
      { g: "♪", t: hasChord ? "Trocar acorde" : "Acorde", on: () => onPickChord(menu.ref) },
      { g: "⇄", t: "Alternativa", on: () => onAlternative(menu.ref) },
      { g: "✎", t: "Nota", on: () => onNote(menu.ref) },
      { g: "¶", t: "Nova seção", on: () => onNewSection(menu.ref) },
      { g: "×2", t: sheet.sections[menu.ref.section].repeat > 1 ? "Sem repetir" : "Repetir ×2", on: () => onRepeat(menu.ref.section) },
    ];
  } else if (menu.kind === "chord") {
    title = `Acorde ${menu.chord}`;
    items = [
      { g: "♪", t: "Trocar", on: () => onPickChord(menu.ref) },
      { g: "◎", t: "Ver notas", on: () => onSeeChord(menu.chord) },
      { g: "←", t: "Mover ←", on: () => onMoveChord(menu.ref, menu.chord, -1) },
      { g: "→", t: "Mover →", on: () => onMoveChord(menu.ref, menu.chord, 1) },
      { g: "✕", t: "Remover", c: colors.highlight, on: () => onRemoveChord(menu.ref, menu.chord) },
    ];
  }
  return (
    <Animated.View
      entering={popIn}
      exiting={FadeOut.duration(110)}
      style={{ backgroundColor: "#241e16", borderWidth: 1, borderColor: "#3a3229", borderRadius: 14, padding: 8, shadowColor: "#000", shadowOpacity: 0.6, shadowRadius: 16, shadowOffset: { width: 0, height: 10 }, elevation: 14 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 4, paddingBottom: 8 }}>
        <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{menu.kind === "section" ? "Tipo da seção" : title}</Text>
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Fechar">
          <Ionicons name="close" size={16} color={colors.meta} />
        </Pressable>
      </View>
      {menu.kind === "section" ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {SECTION_TYPES.map((type) => (
            <Pressable key={type} onPress={() => onSetType(menu.section, type)} style={{ height: 34, paddingHorizontal: 10, borderRadius: 9, borderWidth: 1, borderColor: SECTION_COLOR[type], backgroundColor: sheet.sections[menu.section].type === type ? "rgba(255,255,255,0.08)" : "transparent", justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink }}>{sectionTypeLabel(type)}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {items.map((it) => (
            <Animated.View key={it.t} entering={FadeIn.duration(140)} style={{ width: "31.8%" }}>
              <Pressable onPress={it.on} style={{ height: 56, borderRadius: 10, backgroundColor: "#2c2620", alignItems: "center", justifyContent: "center", gap: 3 }}>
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
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <Pressable onPress={onCancel} style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontFamily: fonts.ui, fontSize: 15, color: colors.ink3 }}>Cancelar</Text>
      </Pressable>
      <Pressable onPress={onOk} style={{ flex: 1, height: 46, borderRadius: 12, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>Salvar</Text>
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
  return <Pressable onPress={onPress} accessibilityLabel="Fechar" style={[StyleSheet.absoluteFill, { zIndex: 20 }]} />;
}
