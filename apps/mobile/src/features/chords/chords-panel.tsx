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
import { addChordToPart, ChordChart, removeChordFromPart, saveChordChart, saveSheet, SongPart, updatePart, useQuery, useRealm } from "@/db";
import { useChordLibrary } from "@/hooks/useChordLibrary";
import { useSongParts } from "@/hooks/useSongParts";
import { chordsInOrder, parseSheet, replaceChordInSection, sectionTypeLabel, serializeSheet } from "@/music/markup";
import { getTuning, TUNINGS } from "@/music/notes";
import { deriveProgression } from "@/music/progression";
import { colors, fonts } from "@/theme";
import { router } from "expo-router";
import { useMemo, useState } from "react";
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

export function ChordsPanel({ songId, sheetText }: { songId: string; sheetText: string }) {
  const realm = useRealm();
  const lib = useChordLibrary();
  const { parts, selected, select } = useSongParts(songId);
  const sheet = useMemo(() => parseSheet(sheetText), [sheetText]);
  const [pick, setPick] = useState<PickTarget | null>(null);
  const [capoOpen, setCapoOpen] = useState(false);
  const [tuningOpen, setTuningOpen] = useState(false);
  const [newProgOpen, setNewProgOpen] = useState(false);
  const [legacyOpen, setLegacyOpen] = useState(false);
  const legacy = useQuery({ type: ChordChart, query: (c) => c.filtered("songId == $0 SORT(createdAt ASC)", songId) }, [songId]);

  const part = selected;
  const isSheet = !!part?.isSheet;

  // Sheet progressions: one per section that has chords.
  const sheetProgs = useMemo(
    () =>
      sheet.sections
        .map((s, i) => ({ index: i, name: s.label ?? sectionTypeLabel(s.type), type: s.type, chords: deriveProgression(chordsInOrder(s)), headerless: s.headerless }))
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
    else stored.forEach((p) => p.chords.forEach(add));
    part?.chords.forEach(add);
    return list;
  }, [isSheet, sheetProgs, stored, part?.chords]);

  if (!part) return <View style={{ flex: 1 }} />;
  const tuning = getTuning(part.tuningId);

  function saveStored(next: StoredProgression[]) {
    if (part) updatePart(realm, part.id, { progressions: JSON.stringify(next) });
  }

  function onPick(name: string) {
    if (!part || !pick) return;
    addChordToPart(realm, part.id, name);
    if (pick.kind === "sheet-replace") {
      const next = replaceChordInSection(sheet, pick.section, pick.from, name);
      saveSheet(realm, songId, serializeSheet(next));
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
      <View style={{ paddingTop: 10 }}>
        <PartBar songId={songId} parts={parts} selectedId={part.id} onSelect={select} />
      </View>
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, flexWrap: "wrap" }}>
        <Chip
          label={part.capo ? `Capo ${part.capo}ª ▾` : "Sem capo ▾"}
          active={part.capo > 0}
          onPress={() => setCapoOpen((v) => !v)}
        />
        <Chip label={`${tuning.name} · ${tuning.strings.join("")} ▾`} onPress={() => setTuningOpen(true)} />
      </View>
      {capoOpen && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 6 }}>
          <Text style={small}>Capo desta parte (0 = sem capo)</Text>
          <CapoPicker value={part.capo} onChange={(k) => updatePart(realm, part.id, { capo: k })} />
        </View>
      )}

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 20 }}>
        {/* chord set */}
        <View>
          <View style={{ flexDirection: "row", alignItems: "center", paddingBottom: 10 }}>
            <Text style={[label, { flex: 1 }]}>ACORDES · {part.name.toUpperCase()}</Text>
            <Pressable onPress={() => setPick({ kind: "add" })} style={{ height: 32, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: colors.accent, justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.accentSoft }}>+ Adicionar</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {partChords.length === 0 && <Text style={[small, { alignSelf: "center", paddingRight: 6 }]}>Nenhum acorde nesta parte ainda</Text>}
            {partChords.map((name) => {
              const shape = lib.byName(name);
              const onSheet = isSheet && sheetProgs.some((p) => p.chords.includes(name));
              return (
                <Pressable
                  key={name}
                  onPress={() => router.push({ pathname: "/chord", params: { name, songId, part: part.id } })}
                  onLongPress={() =>
                    onSheet
                      ? Alert.alert(name, "Este acorde está escrito na Folha. Remova-o de lá para tirá-lo da lista.")
                      : Alert.alert(name, "Tirar este acorde da parte?", [
                          { text: "Cancelar", style: "cancel" },
                          { text: "Tirar", style: "destructive", onPress: () => removeChordFromPart(realm, part.id, name) },
                        ])
                  }
                  style={{ width: 58, paddingVertical: 10, alignItems: "center", gap: 6, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
                >
                  <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 13, color: colors.ink }}>{name}</Text>
                  {shape ? <ChordMini shape={shape} /> : <View style={{ height: 26 }} />}
                </Pressable>
              );
            })}
            <Pressable onPress={() => setPick({ kind: "add" })} accessibilityLabel="Adicionar acorde" style={{ width: 58, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDrag, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 22, color: colors.ink3 }}>+</Text>
            </Pressable>
          </ScrollView>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
            <LinkButton label="Achar no braço" onPress={() => router.push({ pathname: "/chord-finder", params: { songId, part: part.id } })} />
            <LinkButton label="Biblioteca" onPress={() => router.push("/chords")} />
          </View>
        </View>

        {/* progressions */}
        <View>
          <Text style={[label, { paddingBottom: 4 }]}>PROGRESSÕES · {part.name.toUpperCase()}</Text>
          {isSheet ? (
            <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.success, paddingBottom: 10, lineHeight: 15 }}>
              ⟲ Geradas dos acordes na Folha. Trocar um acorde aqui também muda a Folha.
            </Text>
          ) : (
            <View style={{ height: 8 }} />
          )}
          <View style={{ gap: 8 }}>
            {isSheet &&
              (sheetProgs.length === 0 ? (
                <Text style={small}>Coloque acordes sobre a letra na Folha (segure uma palavra → Acorde) e as progressões aparecem aqui.</Text>
              ) : (
                sheetProgs.map((p) => (
                  <ProgressionRow
                    key={p.index}
                    name={p.name}
                    color={SECTION_COLOR[p.type]}
                    chords={p.chords}
                    onChordPress={(c) => setPick({ kind: "sheet-replace", section: p.index, from: c })}
                    onAnalyze={() => router.push({ pathname: "/song/[id]/harmony", params: { id: songId, section: String(p.index) } })}
                  />
                ))
              ))}
            {!isSheet &&
              stored.map((p, i) => (
                <ProgressionRow
                  key={i}
                  name={p.section}
                  color={colors.ink3}
                  chords={p.chords}
                  onChordPress={(c) => {
                    const at = p.chords.indexOf(c);
                    Alert.alert(c, undefined, [
                      { text: "Cancelar", style: "cancel" },
                      { text: "Trocar", onPress: () => setPick({ kind: "stored-replace", index: i, at }) },
                      { text: "Remover", style: "destructive", onPress: () => saveStored(stored.map((x, j) => (j === i ? { ...x, chords: x.chords.filter((_, k) => k !== at) } : x))) },
                    ]);
                  }}
                  onAdd={() => setPick({ kind: "stored-add", index: i })}
                  onDelete={() =>
                    Alert.alert(`Excluir “${p.section}”?`, undefined, [
                      { text: "Cancelar", style: "cancel" },
                      { text: "Excluir", style: "destructive", onPress: () => saveStored(stored.filter((_, j) => j !== i)) },
                    ])
                  }
                />
              ))}
            {!isSheet && (
              <Pressable onPress={() => setNewProgOpen(true)} style={{ height: 40, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDrag, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>+ Progressão</Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* arrangement (song structure, shared by all parts) */}
        {arrangement.length > 0 && (
          <View>
            <Text style={[label, { paddingBottom: 10 }]}>ARRANJO DA MÚSICA · IGUAL EM TODAS AS PARTES</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong }}>
              {arrangement.map((s, i) => (
                <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors.surfaceActive, borderLeftWidth: 3, borderLeftColor: SECTION_COLOR[s.type], overflow: "hidden" }}>
                    {s.label ?? sectionTypeLabel(s.type)}
                    {s.repeat > 1 ? ` ×${s.repeat}` : ""}
                  </Text>
                  {i < arrangement.length - 1 && <Text style={{ color: colors.meta, fontSize: 12 }}>→</Text>}
                </View>
              ))}
            </View>
            <Text style={[small, { paddingTop: 6 }]}>A ordem vem das seções da Folha.</Text>
          </View>
        )}

        {/* v1 free-text charts are kept and editable */}
        {legacy.length > 0 && (
          <View>
            <Text style={[label, { paddingBottom: 8 }]}>CIFRA EM TEXTO (VERSÃO ANTERIOR)</Text>
            <Pressable onPress={() => setLegacyOpen(true)} style={{ padding: 12, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong }}>
              <Text style={{ fontFamily: fonts.mono, fontSize: 12, lineHeight: 20, color: colors.lyric }} numberOfLines={12}>
                {legacy[0].content}
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      <ChordPicker
        visible={pick !== null}
        title={pick?.kind === "sheet-replace" ? `Trocar ${pick.from} em toda a seção` : `Adicionar acorde · ${part.name}`}
        songChords={partChords}
        capo={part.capo}
        onPick={onPick}
        onClose={() => setPick(null)}
        onFindOnNeck={() => (setPick(null), router.push({ pathname: "/chord-finder", params: { songId, part: part.id } }))}
        onOpenLibrary={() => (setPick(null), router.push("/chords"))}
      />

      <TuningModal visible={tuningOpen} part={part} onClose={() => setTuningOpen(false)} />

      <AppModal visible={newProgOpen} onClose={() => setNewProgOpen(false)}>
        <View style={{ gap: 12 }}>
          <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 17, color: colors.ink }}>Nova progressão · {part.name}</Text>
          <Text style={small}>Para qual parte da música?</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {[...new Set([...arrangement.map((s) => s.label ?? sectionTypeLabel(s.type)), "Intro", "Verso", "Refrão", "Ponte", "Solo", "Final"])].map((n) => (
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
        title="Cifra em texto"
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
  onChordPress,
  onAnalyze,
  onAdd,
  onDelete,
}: {
  name: string;
  color: string;
  chords: string[];
  onChordPress: (chord: string) => void;
  onAnalyze?: () => void;
  onAdd?: () => void;
  onDelete?: () => void;
}) {
  return (
    <Pressable onLongPress={onDelete} style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
      <Text style={{ width: 64, fontFamily: fonts.uiSemiBold, fontSize: 13, color }} numberOfLines={1}>{name}</Text>
      <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {chords.map((c, i) => (
          <Pressable key={`${c}${i}`} onPress={() => onChordPress(c)} style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: "#3a3229" }}>
            <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 13, color: CHORD_COLOR }}>{c}</Text>
          </Pressable>
        ))}
        {onAdd && (
          <Pressable onPress={onAdd} style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDrag }}>
            <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 13, color: colors.ink3 }}>+</Text>
          </Pressable>
        )}
      </View>
      {onAnalyze && (
        <Pressable onPress={onAnalyze} accessibilityLabel={`Raio-X de ${name}`} style={{ height: 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: "#4a3b22", justifyContent: "center" }}>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: "#f2c06c" }}>Raio-X</Text>
        </Pressable>
      )}
    </Pressable>
  );
}

function TuningModal({ visible, part, onClose }: { visible: boolean; part: SongPart; onClose: () => void }) {
  const realm = useRealm();
  return (
    <AppModal visible={visible} onClose={onClose}>
      <View style={{ gap: 8 }}>
        <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 17, color: colors.ink, paddingBottom: 4 }}>Afinação · {part.name}</Text>
        {TUNINGS.map((t) => {
          const on = t.id === part.tuningId;
          return (
            <Pressable
              key={t.id}
              onPress={() => {
                updatePart(realm, part.id, { tuningId: t.id });
                onClose();
              }}
              style={{ flexDirection: "row", alignItems: "center", height: 46, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: on ? colors.accent : colors.borderStrong, backgroundColor: on ? colors.surfaceActive : "transparent" }}
            >
              <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 15, color: colors.ink }}>{t.name}</Text>
              <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.meta }}>{t.strings.join(" ")}</Text>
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
