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
import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeOut, SlideInDown, ZoomIn } from "react-native-reanimated";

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
}: {
  visible: boolean;
  title: string;
  /** Chord names already in the song/part. */
  songChords: string[];
  capo?: number;
  onPick: (name: string, isNewToSong: boolean) => void;
  onClose: () => void;
  onFindOnNeck?: () => void;
  onOpenLibrary?: () => void;
}) {
  const lib = useChordLibrary();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"song" | "all">("song");
  const [peek, setPeek] = useState<LibraryChord | null>(null);

  useEffect(() => {
    if (visible) {
      setQuery("");
      setMode(songChords.length ? "song" : "all");
      setPeek(null);
    }
  }, [visible, songChords.length]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (name: string) => !q || name.toLowerCase().startsWith(q);
    if (mode === "song") {
      return songChords
        .filter(match)
        .map((name) => lib.byName(name) ?? ({ name, frets: [-1, -1, -1, -1, -1, -1], baseFret: 1, builtIn: false } as LibraryChord));
    }
    const seen = new Set<string>();
    return lib.all.filter((c) => match(c.name) && !seen.has(c.name) && seen.add(c.name)).slice(0, 60);
  }, [mode, query, songChords, lib]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(10,8,5,0.55)" }} accessibilityLabel="Fechar" />
      <Animated.View
        entering={SlideInDown.springify().damping(20)}
        style={{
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
          paddingBottom: 30,
          gap: 12,
        }}
      >
        <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderDrag }} />
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={{ flex: 1, fontFamily: fonts.uiSemiBold, fontSize: 16, color: colors.ink }} numberOfLines={1}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Fechar">
            <Ionicons name="close" size={20} color={colors.meta} />
          </Pressable>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 46, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.bg }}>
          <Text style={{ fontFamily: fonts.mono, color: colors.meta }}>♪</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Filtrar…"
            placeholderTextColor={colors.faint}
            autoCapitalize="characters"
            autoCorrect={false}
            selectionColor={colors.accent}
            style={{ flex: 1, color: colors.ink, fontFamily: fonts.mono, fontSize: 17 }}
          />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 11, color: colors.meta, lineHeight: 15 }}>
            {mode === "song" ? `Acordes da música (${songChords.length})` : "Todos os acordes · + entra na música"}
            {"\n"}toque escolhe · segure mostra
          </Text>
          <Pressable
            onPress={() => setMode((m) => (m === "song" ? "all" : "song"))}
            style={{ height: 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: "#4a3b22", justifyContent: "center" }}
          >
            <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: "#f2c06c" }}>
              {mode === "song" ? "Todos os acordes ▸" : "◂ Só da música"}
            </Text>
          </Pressable>
        </View>
        <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {items.length === 0 && (
            <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.meta, paddingVertical: 10 }}>
              {mode === "song" ? "Nenhum acorde na música ainda. Toque em “Todos os acordes”." : "Nenhum acorde com esse nome."}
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
                accessibilityLabel={`Acorde ${c.name}`}
                accessibilityHint="Toque para escolher, segure para ver o acorde"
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
        {(onFindOnNeck || onOpenLibrary) && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            {onFindOnNeck && (
              <Pressable onPress={onFindOnNeck} style={{ flex: 1, height: 44, borderRadius: 11, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>Não sei o nome: achar no braço</Text>
              </Pressable>
            )}
            {onOpenLibrary && (
              <Pressable onPress={onOpenLibrary} style={{ width: 110, height: 44, borderRadius: 11, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>Biblioteca</Text>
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
      entering={ZoomIn.springify().damping(18).stiffness(260)}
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
          {sounds ? `com capo ${capo}ª soa ${sounds}` : capo ? "" : "sem capo"}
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
          {start > 1 ? `a partir da ${start}ª casa` : "posição aberta"}
        </Text>
        <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: "#f2c06c" }}>{notes.join(" · ")}</Text>
      </View>
      <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta, textAlign: "center", paddingTop: 8 }}>
        Solte para fechar · toque rápido para escolher
      </Text>
    </Animated.View>
  );
}
