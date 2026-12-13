/**
 * Chord detail: the diagram with the notes actually sounding (for the part's
 * tuning and capo), the chord tones and their intervals, other voicings, and
 * a 0–10 capo picker that adapts the shape to another capo (same sound).
 */
import { CapoPicker } from "@/components/music/part-bar";
import { Fretboard } from "@/components/music/fretboard";
import { SongPart, useObject, useProfile } from "@/db";
import { type LibraryChord, useChordLibrary } from "@/hooks/useChordLibrary";
import { playChords } from "@/media/preview-sound";
import { chordPcs, parseChord, transposeChord } from "@/music/chords";
import { shapesFor } from "@/music/library";
import { getTuning, spell, tuningStringNames } from "@/music/notes";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const INTERVAL_PT: Record<number, string> = {
  0: "tônica",
  1: "2ª menor",
  2: "9ª / 2ª",
  3: "3ª menor",
  4: "3ª maior",
  5: "4ª",
  6: "5ª diminuta",
  7: "5ª",
  8: "5ª aumentada",
  9: "6ª",
  10: "7ª menor",
  11: "7ª maior",
};

export default function ChordDetailScreen() {
  const { name = "", part: partId = "" } = useLocalSearchParams<{ name: string; songId?: string; part?: string }>();
  const lib = useChordLibrary();
  const profile = useProfile();
  const part = useObject(SongPart, partId);
  const tuning = getTuning(part?.tuningId);
  const writtenCapo = part?.capo ?? 0;
  const [capo, setCapo] = useState(writtenCapo);
  const [voicing, setVoicing] = useState(0);
  useEffect(() => setCapo(writtenCapo), [writtenCapo]);

  // Same sound, other capo: the shape name moves the opposite way.
  const shapeName = capo === writtenCapo ? name : transposeChord(name, writtenCapo - capo);
  const sounding = writtenCapo ? transposeChord(name, writtenCapo) : name;
  const voicings = useMemo(() => shapesFor(shapeName, lib.all) as LibraryChord[], [shapeName, lib.all]);
  const shape = voicings[Math.min(voicing, Math.max(0, voicings.length - 1))] ?? lib.byName(shapeName);
  useEffect(() => setVoicing(0), [shapeName]);

  const parsed = parseChord(sounding);
  const root = parsed?.root ?? -1;
  const pcs = chordPcs(sounding);
  const fretted = shape ? shape.frets.filter((f) => f > 0) : [];
  const start = fretted.length && Math.max(...fretted) > 4 ? (shape?.baseFret ?? 1) : 1;
  const below = capo > writtenCapo && shape == null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["bottom"]}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 18 }}>
          <View>
            <Text style={label}>FORMA</Text>
            <Text style={{ fontFamily: fonts.uiBold, fontSize: 38, color: colors.ink, lineHeight: 42 }}>{shapeName}</Text>
          </View>
          <View style={{ paddingBottom: 4, flex: 1 }}>
            <Text style={label}>SOA COMO</Text>
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 22, color: "#f2c06c" }}>{sounding}</Text>
          </View>
          <Pressable
            onPress={() => void playChords([sounding], profile?.previewSound ?? "acoustic")}
            accessibilityLabel={`Ouvir ${sounding}`}
            style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="play" size={20} color={colors.onAccent} />
          </Pressable>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={label}>TOCAR COM CAPO NA CASA {capo !== writtenCapo ? `· ESCRITO COM ${writtenCapo}` : ""}</Text>
          <CapoPicker value={capo} written={writtenCapo} onChange={setCapo} />
        </View>

        {shape ? (
          <Fretboard
            frets={shape.frets}
            barre={shape.barre ?? null}
            startFret={start}
            fretCount={4}
            rowHeight={36}
            stringNames={tuningStringNames(tuning).map((_, s) => spell((tuning.notes[s] + capo) % 12))}
            capoLabel={capo ? `capo ${capo}` : null}
            markAt={(s, f) => {
              const pc = (tuning.notes[s] + capo + f) % 12;
              return { label: spell(pc), root: pc === root };
            }}
          />
        ) : (
          <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: below ? colors.highlight : colors.meta }}>
            Não há um desenho de {shapeName} na biblioteca. Crie um em “Achar no braço”.
          </Text>
        )}

        {voicings.length > 1 && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={[label, { flex: 1 }]}>OUTRAS FORMAS ({voicing + 1}/{voicings.length})</Text>
            <Pressable onPress={() => setVoicing((v) => (v - 1 + voicings.length) % voicings.length)} style={navBtn}>
              <Text style={{ color: colors.ink3 }}>◂</Text>
            </Pressable>
            <Pressable onPress={() => setVoicing((v) => (v + 1) % voicings.length)} style={navBtn}>
              <Text style={{ color: colors.ink3 }}>▸</Text>
            </Pressable>
          </View>
        )}

        {pcs.length > 0 && (
          <View>
            <Text style={[label, { paddingBottom: 8 }]}>NOTAS DO ACORDE · {tuning.name.toUpperCase()}{capo ? `, CAPO ${capo}ª` : ", SEM CAPO"}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {pcs.map((pc) => {
                const iv = (pc - root + 12) % 12;
                const isRoot = iv === 0;
                return (
                  <View key={pc} style={{ minWidth: 72, flexGrow: 1, alignItems: "center", gap: 2, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.bg, borderWidth: 1, borderColor: isRoot ? "#4a3b22" : colors.borderStrong }}>
                    <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 16, color: isRoot ? colors.amber : colors.accentSoft }}>{spell(pc)}</Text>
                    <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{INTERVAL_PT[iv] ?? ""}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const label = { fontFamily: fonts.mono, fontSize: 11, color: colors.meta, letterSpacing: 1 };
const navBtn = { width: 40, height: 36, borderRadius: 8, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center" as const, justifyContent: "center" as const };
