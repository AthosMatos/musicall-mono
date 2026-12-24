/**
 * /song/[id]/tab-builder?part=<partId>&tab=<tablatureId>
 * Build a new tab (no `tab`) or edit one on the neck. Resolves the song, part
 * and tab, then mounts the builder once with its starting state.
 */
import { BackButton } from "@/components/ui/back-button";
import { Song, Tablature, useObject, useQuery } from "@/db";
import { TabBuilder } from "@/features/tabs/tab-builder";
import { belongsToPart, tabSource } from "@/features/tabs/tab-utils";
import { useSongParts } from "@/hooks/useSongParts";
import { emptyTab } from "@/music/tab";
import { colors, fonts } from "@/theme";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function TabBuilderScreen() {
  const { t } = useTranslation();
  const { id = "", part: partParam, tab: tabParam } = useLocalSearchParams<{ id: string; part?: string; tab?: string }>();
  const song = useObject(Song, id);
  const { parts } = useSongParts(id);
  const found = useObject(Tablature, tabParam ?? "");
  const songTabs = useQuery({ type: Tablature, query: (c) => c.filtered("songId == $0", id) }, [id]);

  if (!song || song.deletedAt != null) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["bottom"]}>
        <BackButton style={{ marginLeft: 12, marginTop: 8 }} />
        <Text style={{ fontFamily: fonts.mono, color: colors.meta, padding: 24 }}>{t("song.notFound")}</Text>
      </SafeAreaView>
    );
  }

  const tab = found && found.songId === id ? found : null;
  const part = parts.find((p) => p.id === partParam) ?? parts.find((p) => p.id === tab?.partId) ?? parts[0] ?? null;
  if (!part) {
    // Parts are created on first use; this renders for a frame.
    return <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["bottom"]} />;
  }

  const source = tab ? tabSource(tab) : null;
  const legacy = !!source && source.kind !== "data";
  const initialData = source && source.kind !== "text" ? { ...source.data, tuningId: part.tuningId } : emptyTab(part.tuningId, part.capo);
  const count = songTabs.filter((x) => belongsToPart(x, part.id, parts)).length;
  const initialLabel = tab ? (legacy ? `${tab.label || "Tab"} (braço)` : tab.label || "Tab") : `Tab ${count + 1}`;

  return (
    <TabBuilder
      key={`${part.id}:${tab?.id ?? "new"}`}
      songId={song.id}
      partId={part.id}
      partName={part.name}
      partColor={part.color}
      tabId={tab?.id ?? null}
      legacy={legacy}
      initialLabel={initialLabel}
      initialData={initialData}
    />
  );
}
