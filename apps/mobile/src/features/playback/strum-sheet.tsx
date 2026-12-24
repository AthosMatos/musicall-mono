/**
 * Chooses how the song is strummed: a ready pattern or the eight beats tapped
 * one by one, for the whole song or for one kind of section. Saved as it is
 * changed; while playing, a change is heard right away.
 */
import AppModal from "@/components/ui/modal";
import { setSongStrum, Song, useObject, useRealm } from "@/db";
import { sectionTypeName } from "@/i18n/labels";
import { usePlayback } from "@/media/playback";
import type { SectionType } from "@/music/markup";
import { nextStroke, ONE_STRUM, parseStrum, STRUM_PRESETS, type StrumMap, type StrumScope } from "@/music/strum";
import { colors, fonts } from "@/theme";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useStrumPosition } from "./hooks";
import { STRONG, StrumMark, StrumMarks } from "./strum-marks";

/** The song's strumming patterns, live. */
export function useSongStrum(songId: string): StrumMap {
  const song = useObject(Song, songId);
  return useMemo(() => parseStrum(song?.strum), [song?.strum]);
}

export function StrumSheet({
  songId,
  types,
  scope,
  onScope,
  onClose,
  idPrefix,
  onListen,
  onStop,
}: {
  songId: string;
  /** Section types that have chords, in song order. */
  types: SectionType[];
  /** What is being edited; null = closed. */
  scope: StrumScope | null;
  onScope: (scope: StrumScope) => void;
  onClose: () => void;
  /** Playback ids of this screen (e.g. "sheet:"). */
  idPrefix: string;
  /** Plays the scope with these patterns (the just-changed ones, before the database settles). */
  onListen: (scope: StrumScope, map: StrumMap) => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  const realm = useRealm();
  const map = useSongStrum(songId);
  const { playing } = usePlayback();
  const mine = !!playing && playing.id.startsWith(idPrefix);
  const at = useStrumPosition(idPrefix);
  const open = scope ?? "all";
  const pattern = map[open] ?? map.all ?? ONE_STRUM;
  const inherits = open !== "all" && !map[open];

  function change(next: StrumMap) {
    setSongStrum(realm, songId, next);
    if (mine) onListen(open, next);
  }
  const setPattern = (p: string) => change({ ...map, [open]: p });
  function reset() {
    const next = { ...map };
    delete next[open];
    change(next);
  }

  const scopes: StrumScope[] = ["all", ...types];
  return (
    <AppModal
      visible={scope !== null}
      onClose={onClose}
      title={t("strum.title")}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable onPress={reset} disabled={open === "all" ? !map.all : inherits} accessibilityRole="button" style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center", opacity: (open === "all" ? !map.all : inherits) ? 0.4 : 1 }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 14, color: colors.ink3 }}>{open === "all" ? t("strum.backToOne") : t("strum.sameAsSong")}</Text>
          </Pressable>
          <Pressable onPress={() => (mine ? onStop() : onListen(open, map))} accessibilityRole="button" style={{ flex: 1, height: 46, borderRadius: 12, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 15, color: colors.onAccent }}>{mine ? t("playback.stop") : t("strum.listen")}</Text>
          </Pressable>
        </View>
      }
    >
      <View style={{ gap: 12 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" contentContainerStyle={{ gap: 6 }}>
          {scopes.map((s) => {
            const on = s === open;
            return (
              <Pressable key={s} onPress={() => onScope(s)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={{ height: 36, paddingHorizontal: 13, borderRadius: 10, borderWidth: 1, borderColor: on ? colors.accent : colors.borderStrong, backgroundColor: on ? colors.surfaceActive : "transparent", flexDirection: "row", gap: 6, alignItems: "center" }}>
                <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 13, color: on ? colors.ink : colors.meta }}>{s === "all" ? t("playback.wholeSong") : sectionTypeName(s)}</Text>
                {s !== "all" && !!map[s] && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: STRONG }} />}
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={{ gap: 6 }}>
          {STRUM_PRESETS.map((p) => {
            const on = p.pattern === pattern;
            return (
              <Pressable key={p.id} onPress={() => setPattern(p.pattern)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={{ height: 42, paddingHorizontal: 12, borderRadius: 11, borderWidth: 1, borderColor: on ? colors.accent : colors.borderStrong, backgroundColor: on ? "rgba(194,94,68,0.12)" : colors.surface, flexDirection: "row", alignItems: "center" }}>
                <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.ui, fontSize: 14, color: colors.ink }}>{t(`strum.preset.${p.id}`)}</Text>
                <StrumMarks pattern={p.pattern} size={14} />
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {[...pattern].map((c, i) => {
            const lit = at?.slot === i && at.pattern === pattern;
            return (
              <Pressable
                key={i}
                onPress={() => setPattern(pattern.slice(0, i) + nextStroke(c) + pattern.slice(i + 1))}
                accessibilityRole="button"
                accessibilityLabel={t("strum.beatA11y", { beat: i % 2 ? `${(i + 1) / 2} &` : i / 2 + 1, stroke: t(`strum.stroke.${c === "." ? "rest" : c}`) })}
                style={{ flex: 1, height: 58, borderRadius: 9, borderWidth: lit ? 2 : 1, borderColor: lit ? STRONG : colors.borderStrong, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", gap: 2 }}
              >
                <StrumMark stroke={c} size={18} />
                <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.meta }}>{i % 2 ? "&" : i / 2 + 1}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.meta }}>{t("strum.hint")}</Text>
      </View>
    </AppModal>
  );
}
