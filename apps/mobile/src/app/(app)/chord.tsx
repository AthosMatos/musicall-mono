/**
 * Chord detail: the diagram with the notes actually sounding (for the part's
 * tuning and capo), the chord tones and their intervals, every voicing of the
 * chord as a row of mini cards, and a 0–10 capo picker that adapts the shape
 * to another capo (same sound). Opened from a song, it also picks which
 * voicing the song uses for this chord (`Song.chordShapes`).
 */
import { BackButton } from "@/components/ui/back-button";
import { ChordMini } from "@/components/music/chord-mini";
import { CapoPicker } from "@/components/music/part-bar";
import { Fretboard } from "@/components/music/fretboard";
import { setSongChordShape, Song, SongPart, useObject, useProfile, useRealm } from "@/db";
import { type LibraryChord, useChordLibrary } from "@/hooks/useChordLibrary";
import { shapePosition, useSongShapes } from "@/hooks/useSongShapes";
import { playChords, playVoicings } from "@/media/preview-sound";
import { chordPcs, parseChord, transposeChord } from "@/music/chords";
import { fretsToString, shapesFor } from "@/music/library";
import { getTuning, spell, tuningStringNames } from "@/music/notes";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const VIEWED = "#8fb8de";
const VIEWED_BG = "#1f242a";

export default function ChordDetailScreen() {
  const { t } = useTranslation();
  const { name = "", songId = "", part: partId = "" } = useLocalSearchParams<{ name: string; songId?: string; part?: string }>();
  const realm = useRealm();
  const lib = useChordLibrary();
  const song = useObject({ type: Song, primaryKey: songId, keyPaths: ["title"] });
  const songShapes = useSongShapes(songId || undefined);
  const profile = useProfile();
  const part = useObject(SongPart, partId);
  const tuning = getTuning(part?.tuningId);
  const tuningName = t(`chordTools.tuning.${tuning.id}`);
  const writtenCapo = part?.capo ?? 0;
  const [capo, setCapo] = useState(writtenCapo);
  /** The voicing being looked at, by frets — only while `name` is `shapeName`. */
  const [viewed, setViewed] = useState<{ name: string; frets: string } | null>(null);
  useEffect(() => setCapo(writtenCapo), [writtenCapo]);

  // Same sound, other capo: the shape name moves the opposite way.
  const shapeName = capo === writtenCapo ? name : transposeChord(name, writtenCapo - capo);
  const sounding = writtenCapo ? transposeChord(name, writtenCapo) : name;
  const voicings = useMemo(() => {
    const seen = new Set<string>();
    return (shapesFor(shapeName, lib.all) as LibraryChord[]).filter((v) => {
      const key = fretsToString(v.frets);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [shapeName, lib.all]);

  // The song's choice is for the chord as written; with the capo moved the
  // cards show another chord's shapes, so the song controls step aside.
  const inSong = !!song && shapeName === name;
  const songShape = inSong ? songShapes.shapeFor(name) : null;
  const songKey = songShape ? fretsToString(songShape.frets) : null;
  const chosenShape = inSong && songShapes.chosenFrets(name) ? songShape : null;
  const viewedKey = viewed?.name === shapeName ? viewed.frets : songKey;
  const index = Math.max(0, viewedKey ? voicings.findIndex((v) => fretsToString(v.frets) === viewedKey) : 0);
  const shape = voicings[index] ?? lib.byName(shapeName);
  const isSongShape = !!shape && songKey === fretsToString(shape.frets);
  const cardPos = (s: LibraryChord) => {
    const n = shapePosition(s);
    return n ? t("chordShape.card.fret", { n }) : t("chordShape.card.open");
  };
  const sentencePos = (s: LibraryChord) => {
    const n = shapePosition(s);
    return n ? t("chordShape.sentencePos.fret", { n }) : t("chordShape.sentencePos.open");
  };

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
          <BackButton style={{ marginRight: -12, marginBottom: 3 }} />
          <View>
            <Text style={label}>{t("chordTools.detail.shape")}</Text>
            <Text style={{ fontFamily: fonts.uiBold, fontSize: 38, color: colors.ink, lineHeight: 42 }}>{shapeName}</Text>
          </View>
          <View style={{ paddingBottom: 4, flex: 1 }}>
            <Text style={label}>{t("chordTools.detail.soundsAs")}</Text>
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 22, color: "#f2c06c" }}>{sounding}</Text>
          </View>
          <Pressable
            onPress={() => {
              const instrument = profile?.previewSound ?? "acoustic";
              // The shape on screen, as fretted (with the capo), else the chord by name.
              const midi = shape ? shape.frets.flatMap((f, st) => (f < 0 ? [] : [tuning.midi[st] + capo + f])) : [];
              void (midi.length ? playVoicings([midi], instrument) : playChords([sounding], instrument));
            }}
            accessibilityLabel={t("chordTools.detail.listen", { name: sounding })}
            style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="play" size={20} color={colors.onAccent} />
          </Pressable>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={label}>{t("chordTools.detail.capoHeader")} {capo !== writtenCapo ? t("chordTools.detail.writtenWith", { n: writtenCapo }) : ""}</Text>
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
            capoLabel={capo ? t("chordTools.detail.capoLabel", { n: capo }) : null}
            markAt={(s, f) => {
              const pc = (tuning.notes[s] + capo + f) % 12;
              return { label: spell(pc), root: pc === root };
            }}
          />
        ) : (
          <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: below ? colors.highlight : colors.meta }}>
            {t("chordTools.detail.noShape", { name: shapeName })}
          </Text>
        )}

        {voicings.length > 1 && (
          <View style={{ gap: 8 }}>
            <Text style={label}>{t("chordShape.shapesOf", { name: shapeName, i: index + 1, n: voicings.length })}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {voicings.map((v, i) => {
                const key = fretsToString(v.frets);
                const isViewed = i === index;
                const isSong = key === songKey;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setViewed({ name: shapeName, frets: key })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isViewed }}
                    accessibilityLabel={t("chordShape.cardLabel", { i: i + 1, n: voicings.length, pos: cardPos(v) }) + (isSong ? `, ${t("chordShape.inSongBadge")}` : "")}
                    style={{
                      width: 74,
                      paddingVertical: 10,
                      alignItems: "center",
                      gap: 6,
                      borderRadius: 12,
                      borderWidth: isViewed || isSong ? 1.5 : 1,
                      borderColor: isSong ? colors.accent : isViewed ? VIEWED : colors.borderStrong,
                      backgroundColor: isViewed ? VIEWED_BG : colors.surface,
                    }}
                  >
                    <ChordMini shape={v} fretWidth={9} stringGap={6} dot={6} />
                    <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: isViewed ? colors.ink : colors.meta }}>{cardPos(v)}</Text>
                    {isSong && (
                      <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: colors.accent }}>
                        <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 9, color: colors.onAccent }}>{t("chordShape.inSongBadge")}</Text>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {inSong && song && shape && voicings.length > 1 && (
          <View style={{ gap: 10 }}>
            <Pressable
              disabled={isSongShape}
              onPress={() => setSongChordShape(realm, songId, name, fretsToString(shape.frets))}
              accessibilityRole="button"
              accessibilityState={{ disabled: isSongShape }}
              style={{ height: 52, borderRadius: 14, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", opacity: isSongShape ? 0.5 : 1 }}
            >
              <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>
                {isSongShape ? t("chordShape.isSongShape") : t("chordShape.useInSong")}
              </Text>
            </Pressable>
            <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.meta }}>
              {chosenShape
                ? t("chordShape.usesShape", { title: song.title, pos: sentencePos(chosenShape) })
                : t("chordShape.usesDefault", { title: song.title })}
              {t("chordShape.appearsEverywhere")}
            </Text>
            {chosenShape && (
              <Pressable onPress={() => setSongChordShape(realm, songId, name, null)} hitSlop={8} accessibilityRole="button" style={{ alignSelf: "flex-start" }}>
                <Text style={{ fontFamily: fonts.uiMedium, fontSize: 13, color: colors.accentSoft, textDecorationLine: "underline" }}>
                  {t("chordShape.backToDefault")}
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {pcs.length > 0 && (
          <View>
            <Text style={[label, { paddingBottom: 8 }]}>{capo ? t("chordTools.detail.notesHeaderCapo", { tuning: tuningName.toUpperCase(), n: capo }) : t("chordTools.detail.notesHeaderNoCapo", { tuning: tuningName.toUpperCase() })}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {pcs.map((pc) => {
                const iv = (pc - root + 12) % 12;
                const isRoot = iv === 0;
                return (
                  <View key={pc} style={{ minWidth: 72, flexGrow: 1, alignItems: "center", gap: 2, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.bg, borderWidth: 1, borderColor: isRoot ? "#4a3b22" : colors.borderStrong }}>
                    <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 16, color: isRoot ? colors.amber : colors.accentSoft }}>{spell(pc)}</Text>
                    <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{t(`chordTools.interval.${iv}`)}</Text>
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
