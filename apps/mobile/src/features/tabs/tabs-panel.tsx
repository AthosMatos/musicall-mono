/**
 * The song screen's "Tab" tab: part selector, the part's tuning and a
 * "Notas reais" toggle, then every tab of the selected part. v1 tabs (no part)
 * are listed under the first part so nothing from before disappears.
 */
import { tuningName } from "@/i18n/labels";
import { PartBar } from "@/components/music/part-bar";
import AppModal from "@/components/ui/modal";
import { MonoEditorModal } from "@/components/ui/mono-editor-modal";
import { deleteTablature, saveTablature, Song, Tablature, updatePart, useObject, useProfile, useQuery, useRealm } from "@/db";
import { remainingInStep, usePlayingStep } from "@/features/playback/hooks";
import { tabSteps } from "@/features/playback/sequence";
import { TransportBar } from "@/features/playback/transport-bar";
import { useCollapse } from "@/features/song/collapse";
import Animated from "react-native-reanimated";
import { currentPlaybackId, type PlayStep, playSequence, stopPlayback, usePlayback } from "@/media/playback";
import { adaptTab, type TabData } from "@/music/tab";
import { useSongParts } from "@/hooks/useSongParts";
import { getTuning, TUNINGS } from "@/music/notes";
import { colors, fonts } from "@/theme";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Text, TextInput, View } from "react-native";
import { Press } from "@/components/ui/press";
import { TabCard } from "./tab-card";
import { belongsToPart, tabBuilderHref, tabColors, tabSource, tuningChipLabel } from "./tab-utils";

export function TabsPanel({ songId }: { songId: string }) {
  const { t } = useTranslation();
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

  // Playback: ▶ on a card plays that tab (eighth notes at the song's tempo, notes ringing);
  // the transport plays every tab of the part in order.
  const song = useObject(Song, songId);
  const profile = useProfile();
  const { playing: anyPlaying } = usePlayback();
  const now = usePlayingStep("tab:*");
  const collapse = useCollapse();
  const songBpm = song?.bpm ?? 90;
  useEffect(
    () => () => {
      if (currentPlaybackId()?.startsWith("tab:")) stopPlayback();
    },
    [],
  );
  const stepsOf = (data: TabData, capo: number, tabId: string): PlayStep[] =>
    tabSteps({ ...data, events: adaptTab(data, capo).events }, getTuning(data.tuningId).midi, capo).map((st) => ({ ...st, ref: { tab: tabId, event: st.ref as number } }));
  const play = (id: string, label: string, steps: PlayStep[]) =>
    steps.length ? void playSequence({ id, label, steps, bpm: songBpm, instrument: profile?.previewSound ?? "acoustic", ring: true }) : undefined;
  const playAll = () =>
    play(
      "tab:all",
      t("playback.wholeSong"),
      tabs.flatMap((tab) => {
        const src = tabSource(tab);
        return src.kind === "text" ? [] : stepsOf(src.data, capoByTab[tab.id] ?? src.data.writtenCapo, tab.id);
      }),
    );
  const playingIn = (tabId: string) => {
    if (!now) return null;
    const ref = now.playing.steps[now.index]?.ref as { tab: string; event: number } | undefined;
    if (!ref || ref.tab !== tabId) return null;
    return { event: ref.event, key: `${now.playing.id}:${now.playing.startedAt}:${now.index}`, remaining: remainingInStep(now.playing, now.index) };
  };
  const textEditing = textEditId ? (allTabs.find((t) => t.id === textEditId) ?? null) : null;

  function openMenu(tab: Tablature) {
    const { id, label } = tab;
    Alert.alert(label || t("tabTools.panel.defaultTitle"), undefined, [
      { text: t("tabTools.panel.rename"), onPress: () => setRenaming({ id, name: label }) },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          Alert.alert(t("tabTools.panel.deleteTitle", { label }), t("tabTools.panel.deleteBody"), [
            { text: t("common.cancel"), style: "cancel" },
            { text: t("common.delete"), style: "destructive", onPress: () => deleteTablature(realm, id) },
          ]),
      },
      { text: t("common.cancel"), style: "cancel" },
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
      <Animated.ScrollView onScroll={collapse.onScroll} scrollEventThrottle={16} style={{ flex: 1 }} contentContainerStyle={{ paddingTop: collapse.paddingTop, paddingBottom: 110 }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingTop: 10 }}>
          <PartBar songId={songId} parts={parts} selectedId={selected?.id ?? null} onSelect={select} />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}>
          <Press
            onPress={() => setTuningOpen(true)}
            disabled={!selected}
            accessibilityRole="button"
            accessibilityLabel={t("tabTools.panel.tuningA11y", { name: tuningName(tuning) })}
            style={{ minHeight: 36, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.borderStrong }}
          >
            <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>{tuningChipLabel(tuning)} ▾</Text>
          </Press>
          <Press
            onPress={() => setShowNotes((v) => !v)}
            accessibilityRole="switch"
            accessibilityState={{ checked: showNotes }}
            accessibilityLabel={t("tabTools.panel.realNotes")}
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
            <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.ink }}>{t("tabTools.panel.realNotes")}</Text>
          </Press>
        </View>

        {selected && tabs.length === 0 && (
          <View style={{ marginHorizontal: 12, marginTop: 10, paddingVertical: 28, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderDrag }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 14, lineHeight: 21, color: colors.meta, textAlign: "center" }}>
              {t("tabTools.panel.emptyState", { part: selected.name })}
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
                playing={playingIn(t.id)}
                isPlaying={anyPlaying?.id === `tab:${t.id}`}
                onPlay={
                  source.kind === "text"
                    ? undefined
                    : () => (anyPlaying?.id === `tab:${t.id}` ? stopPlayback() : play(`tab:${t.id}`, t.label, stepsOf(source.data, capoByTab[t.id] ?? written, t.id)))
                }
              />
            );
          })}

        {tabs.length > 0 && showNotes && (
          <View style={{ flexDirection: "row", gap: 14, paddingHorizontal: 18, paddingTop: 10 }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>
              <Text style={{ fontFamily: fonts.monoSemiBold, color: colors.ink }}>3</Text> {t("tabTools.panel.legendFret")}
            </Text>
            <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>
              <Text style={{ fontFamily: fonts.monoSemiBold, color: tabColors.noteAmber }}>C</Text> {t("tabTools.panel.legendNote")}
            </Text>
          </View>
        )}
      </Animated.ScrollView>

      {tabs.length > 0 && <TransportBar idPrefix="tab:" idleLabel={t("playback.playAll")} songBpm={songBpm} onPlay={playAll} bottom={14} />}

      {selected && (
        <Press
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
          <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 16, color: colors.onAccent }}>{t("tabTools.panel.newTab")}</Text>
        </Press>
      )}

      {/* tuning list → saved on the part */}
      <AppModal visible={tuningOpen} onClose={() => setTuningOpen(false)} title={t("tabTools.panel.tuningTitle")}>
        <View accessibilityRole="radiogroup" style={{ gap: 6 }}>
          {TUNINGS.map((tn) => {
            const on = tn.id === tuning.id;
            return (
              <Press
                key={tn.id}
                onPress={() => {
                  if (selected) updatePart(realm, selected.id, { tuningId: tn.id });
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
                <Text style={{ flex: 1, fontFamily: fonts.uiSemiBold, fontSize: 14, color: on ? colors.ink : colors.ink2 }}>{tuningName(tn)}</Text>
                <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.meta }}>{tn.strings.join(" ")}</Text>
              </Press>
            );
          })}
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta, paddingTop: 4 }}>
            {t("tabTools.panel.tuningHint", { part: selected?.name ?? "" })}
          </Text>
        </View>
      </AppModal>

      {/* rename */}
      <AppModal visible={renaming !== null} onClose={() => setRenaming(null)} title={t("tabTools.panel.renameTitle")}>
        <View style={{ gap: 12 }}>
          <TextInput
            value={renaming?.name ?? ""}
            onChangeText={(name) => setRenaming((r) => (r ? { ...r, name } : r))}
            maxLength={60}
            autoFocus
            placeholder={t("tabTools.panel.renamePlaceholder")}
            placeholderTextColor={colors.faint}
            selectionColor={colors.accent}
            onSubmitEditing={saveRename}
            style={{ height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 12, color: colors.ink, fontFamily: fonts.ui, fontSize: 15 }}
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Press
              onPress={() => setRenaming(null)}
              accessibilityRole="button"
              style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}
            >
              <Text style={{ fontFamily: fonts.ui, fontSize: 15, color: colors.ink3 }}>{t("common.cancel")}</Text>
            </Press>
            <Press
              onPress={saveRename}
              accessibilityRole="button"
              style={{ flex: 1, height: 46, borderRadius: 12, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}
            >
              <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>{t("common.save")}</Text>
            </Press>
          </View>
        </View>
      </AppModal>

      {/* v1 free-text tabs */}
      <MonoEditorModal
        visible={textEditing !== null}
        title={textEditing ? t("tabTools.panel.editTextTitleNamed", { label: textEditing.label }) : t("tabTools.panel.editTextTitle")}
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
