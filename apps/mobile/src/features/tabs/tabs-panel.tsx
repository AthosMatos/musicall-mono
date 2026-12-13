/**
 * The song screen's "Tab" tab: part selector, the part's tuning and a
 * "Notas reais" toggle, then every tab of the selected part. v1 tabs (no part)
 * are listed under the first part so nothing from before disappears.
 */
import { PartBar } from "@/components/music/part-bar";
import AppModal from "@/components/ui/modal";
import { MonoEditorModal } from "@/components/ui/mono-editor-modal";
import { deleteTablature, saveTablature, Tablature, updatePart, useQuery, useRealm } from "@/db";
import { useSongParts } from "@/hooks/useSongParts";
import { getTuning, TUNINGS } from "@/music/notes";
import { colors, fonts } from "@/theme";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { TabCard } from "./tab-card";
import { belongsToPart, tabBuilderHref, tabColors, tabSource, tuningChipLabel } from "./tab-utils";

export function TabsPanel({ songId }: { songId: string }) {
  const realm = useRealm();
  const { parts, selected, select } = useSongParts(songId);
  const allTabs = useQuery({ type: Tablature, query: (c) => c.filtered("songId == $0 SORT(createdAt ASC)", songId) }, [songId]);

  const [showNotes, setShowNotes] = useState(true);
  const [tuningOpen, setTuningOpen] = useState(false);
  /** Display capo per tab id (defaults to the capo it was written with). */
  const [capoByTab, setCapoByTab] = useState<Record<string, number>>({});
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [textEditId, setTextEditId] = useState<string | null>(null);

  const tuning = getTuning(selected?.tuningId);
  const tabs = selected ? allTabs.filter((t) => belongsToPart(t, selected.id, parts)) : [];
  const textEditing = textEditId ? (allTabs.find((t) => t.id === textEditId) ?? null) : null;

  function openMenu(tab: Tablature) {
    const { id, label } = tab;
    Alert.alert(label || "Tab", undefined, [
      { text: "Renomear", onPress: () => setRenaming({ id, name: label }) },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () =>
          Alert.alert(`Excluir “${label}”?`, "A tab será apagada. Não dá para desfazer.", [
            { text: "Cancelar", style: "cancel" },
            { text: "Excluir", style: "destructive", onPress: () => deleteTablature(realm, id) },
          ]),
      },
      { text: "Cancelar", style: "cancel" },
    ]);
  }

  function saveRename() {
    if (!renaming) return;
    const tab = allTabs.find((t) => t.id === renaming.id);
    const name = renaming.name.trim();
    if (tab && name) saveTablature(realm, songId, { id: tab.id, label: name, content: tab.content });
    setRenaming(null);
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: 10 }}>
        <PartBar songId={songId} parts={parts} selectedId={selected?.id ?? null} onSelect={select} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}>
          <Pressable
            onPress={() => setTuningOpen(true)}
            disabled={!selected}
            accessibilityRole="button"
            accessibilityLabel={`Afinação: ${tuning.name}. Alterar`}
            style={{ minHeight: 36, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.borderStrong }}
          >
            <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>{tuningChipLabel(tuning)} ▾</Text>
          </Pressable>
          <Pressable
            onPress={() => setShowNotes((v) => !v)}
            accessibilityRole="switch"
            accessibilityState={{ checked: showNotes }}
            accessibilityLabel="Notas reais"
            style={{
              minHeight: 36,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 10,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: showNotes ? tabColors.notesOnBorder : colors.borderStrong,
              backgroundColor: showNotes ? tabColors.notesOnBg : "transparent",
            }}
          >
            <View style={{ width: 26, height: 16, borderRadius: 8, backgroundColor: showNotes ? colors.amber : tabColors.switchOff }}>
              <View style={{ position: "absolute", top: 2, left: showNotes ? 12 : 2, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.onAccent }} />
            </View>
            <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink }}>Notas reais</Text>
          </Pressable>
        </View>

        {selected && tabs.length === 0 && (
          <View style={{ marginHorizontal: 12, marginTop: 10, paddingVertical: 28, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDrag }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 14, lineHeight: 21, color: colors.meta, textAlign: "center" }}>
              Nenhuma tab na parte {selected.name} ainda.{"\n"}Toque em “Nova tab” para montar no braço.
            </Text>
          </View>
        )}

        {selected &&
          tabs.map((t) => {
            const source = tabSource(t);
            const written = source.kind === "text" ? 0 : source.data.writtenCapo;
            return (
              <TabCard
                key={t.id}
                label={t.label}
                content={t.content}
                source={source}
                tuning={tuning}
                capo={capoByTab[t.id] ?? written}
                onCapo={(k) => setCapoByTab((m) => ({ ...m, [t.id]: k }))}
                showNotes={showNotes}
                onEditNeck={() => router.push(tabBuilderHref(songId, selected.id, t.id))}
                onEditText={() => setTextEditId(t.id)}
                onMenu={() => openMenu(t)}
              />
            );
          })}

        {tabs.length > 0 && showNotes && (
          <View style={{ flexDirection: "row", gap: 14, paddingHorizontal: 18, paddingTop: 10 }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>
              <Text style={{ fontFamily: fonts.monoSemiBold, color: colors.ink }}>3</Text> casa
            </Text>
            <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>
              <Text style={{ fontFamily: fonts.monoSemiBold, color: tabColors.noteAmber }}>C</Text> nota que soa
            </Text>
          </View>
        )}
      </ScrollView>

      {selected && (
        <Pressable
          onPress={() => router.push(tabBuilderHref(songId, selected.id))}
          accessibilityRole="button"
          style={({ pressed }) => ({
            marginHorizontal: 16,
            marginTop: 6,
            marginBottom: 12,
            height: 50,
            borderRadius: 12,
            backgroundColor: colors.accent,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 16, color: colors.onAccent }}>+ Nova tab</Text>
        </Pressable>
      )}

      {/* tuning list → saved on the part */}
      <AppModal visible={tuningOpen} onClose={() => setTuningOpen(false)} title="Afinação da parte">
        <View accessibilityRole="radiogroup" style={{ gap: 6 }}>
          {TUNINGS.map((t) => {
            const on = t.id === tuning.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => {
                  if (selected) updatePart(realm, selected.id, { tuningId: t.id });
                  setTuningOpen(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                style={{
                  minHeight: 48,
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: 14,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: on ? colors.accent : colors.borderStrong,
                  backgroundColor: on ? colors.surfaceActive : colors.surface,
                }}
              >
                <Text style={{ flex: 1, fontFamily: fonts.uiSemiBold, fontSize: 14, color: on ? colors.ink : colors.ink2 }}>{t.name}</Text>
                <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.meta }}>{t.strings.join(" ")}</Text>
              </Pressable>
            );
          })}
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta, paddingTop: 4 }}>
            Vale para a parte {selected?.name ?? ""}: muda os nomes das cordas e as notas reais das tabs dela.
          </Text>
        </View>
      </AppModal>

      {/* rename */}
      <AppModal visible={renaming !== null} onClose={() => setRenaming(null)}>
        <View style={{ gap: 12 }}>
          <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 17, color: colors.ink }}>Renomear tab</Text>
          <TextInput
            value={renaming?.name ?? ""}
            onChangeText={(name) => setRenaming((r) => (r ? { ...r, name } : r))}
            maxLength={60}
            autoFocus
            placeholder="ex.: riff do verso"
            placeholderTextColor={colors.faint}
            selectionColor={colors.accent}
            onSubmitEditing={saveRename}
            style={{ height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 12, color: colors.ink, fontFamily: fonts.ui, fontSize: 15 }}
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable
              onPress={() => setRenaming(null)}
              accessibilityRole="button"
              style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}
            >
              <Text style={{ fontFamily: fonts.ui, fontSize: 15, color: colors.ink3 }}>Cancelar</Text>
            </Pressable>
            <Pressable
              onPress={saveRename}
              accessibilityRole="button"
              style={{ flex: 1, height: 46, borderRadius: 12, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}
            >
              <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>Salvar</Text>
            </Pressable>
          </View>
        </View>
      </AppModal>

      {/* v1 free-text tabs */}
      <MonoEditorModal
        visible={textEditing !== null}
        title={textEditing ? `Editar texto · ${textEditing.label}` : "Editar texto"}
        placeholder={"e|---0---3---|\nB|---1---0---|\nG|---0---0---|\nD|---2---0---|\nA|---3---2---|\nE|-------3---|"}
        initialValue={textEditing?.content ?? ""}
        onClose={() => setTextEditId(null)}
        onSave={(content) => {
          if (textEditing) saveTablature(realm, songId, { id: textEditing.id, label: textEditing.label, content });
          setTextEditId(null);
        }}
      />
    </View>
  );
}
