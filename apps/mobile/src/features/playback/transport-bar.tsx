/**
 * The bar at the bottom of the Sheet, Cifra and Tab while playing: ▶ / ❚❚,
 * what is playing and the current chord, a progress track with the needle,
 * the tempo (opens a sheet with BPM and chord length) and loop.
 */
import AppModal from "@/components/ui/modal";
import { playbackPosition, setPlaybackSettings, stopPlayback, usePlayback } from "@/media/playback";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { usePlayingStep } from "./hooks";
import { StrumLane, StrumMark } from "./strum-marks";

const NEEDLE = "#ee5b36";

export function TransportBar({
  idPrefix,
  idleLabel,
  songBpm,
  onPlay,
  bottom,
  labelOf,
  strumOn,
  onStrum,
}: {
  /** Only playback whose id starts with this shows here (e.g. "sheet:"). */
  idPrefix: string;
  /** What ▶ plays from here when nothing is playing (e.g. "Tocar tudo"). */
  idleLabel: string;
  songBpm: number;
  onPlay: () => void;
  bottom: number;
  /** A label from the playing step's ref (e.g. the section it is in), over the playback's own label. */
  labelOf?: (ref: unknown) => string | null;
  /** The song has a strumming pattern. */
  strumOn?: boolean;
  /** Opens the strumming patterns; without it there is no strum button. */
  onStrum?: () => void;
}) {
  const { t } = useTranslation();
  const { playing, settings } = usePlayback();
  const mine = playing && playing.id.startsWith(idPrefix) ? playing : null;
  const now = usePlayingStep(`${idPrefix}*`);
  const [tempoOpen, setTempoOpen] = useState(false);
  const bpm = settings.bpm ?? songBpm;

  // Progress needle: glides linearly to the end, restarts when playback (or a loop) restarts.
  const frac = useSharedValue(0);
  const [trackW, setTrackW] = useState(0);
  useEffect(() => {
    cancelAnimation(frac);
    if (!mine?.startedAt) {
      frac.value = 0;
      return;
    }
    const run = () => {
      const pos = playbackPosition(mine);
      const at = pos ? pos.elapsed / mine.total : 0;
      frac.value = at;
      frac.value = withTiming(1, { duration: Math.max(0, (1 - at) * mine.total * 1000), easing: Easing.linear });
    };
    run();
    if (!mine.loop) return;
    const id = setInterval(run, mine.total * 1000);
    return () => clearInterval(id);
  }, [mine, frac]);
  const needleStyle = useAnimatedStyle(() => ({ transform: [{ translateX: frac.value * trackW }] }));
  const fillStyle = useAnimatedStyle(() => ({ width: frac.value * trackW }));

  const current = now ? now.playing.steps[now.index] : null;
  const next = now ? now.playing.steps[now.index + 1] : null;

  return (
    <>
      {onStrum && <StrumLane idPrefix={idPrefix} bottom={bottom + 68} />}
      <View style={{ position: "absolute", left: 12, right: 12, bottom, height: 60, borderRadius: 30, backgroundColor: "#241e16", borderWidth: 1, borderColor: colors.borderDrag, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 6, paddingRight: 10 }}>
        <Pressable
          onPress={() => (mine ? stopPlayback() : onPlay())}
          accessibilityRole="button"
          accessibilityLabel={mine ? t("playback.stop") : idleLabel}
          style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name={mine ? "pause" : "play"} size={20} color={colors.onAccent} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.uiSemiBold, fontSize: 13, color: colors.ink }}>
            {mine ? ((current && labelOf?.(current.ref)) ?? mine.label) : idleLabel}
            <Text style={{ fontFamily: fonts.ui, color: colors.meta }}>
              {mine
                ? !mine.startedAt
                  ? ` · ${t("playback.preparing")}`
                  : current?.chord
                    ? ` · ${current.chord}${next?.chord && next.chord !== current.chord ? ` → ${next.chord}` : ""}`
                    : ""
                : ` · ${t("playback.bpm", { bpm })}`}
            </Text>
          </Text>
          <View onLayout={(e) => setTrackW(e.nativeEvent.layout.width)} style={{ height: 6, borderRadius: 3, backgroundColor: colors.waveMuted }}>
            {mine && (
              <>
                <Animated.View style={[{ position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 3, backgroundColor: colors.accent }, fillStyle]} />
                <Animated.View style={[{ position: "absolute", left: -1, top: -5, width: 2, height: 16, borderRadius: 1, backgroundColor: NEEDLE }, needleStyle]} />
              </>
            )}
          </View>
        </View>
        {onStrum && (
          <Pressable
            onPress={onStrum}
            accessibilityRole="button"
            accessibilityLabel={t("strum.title")}
            accessibilityState={{ selected: strumOn }}
            style={{ height: 32, paddingHorizontal: 6, borderRadius: 10, borderWidth: 1, borderColor: strumOn ? colors.accent : colors.borderDrag, backgroundColor: strumOn ? "rgba(194,94,68,0.15)" : "transparent", flexDirection: "row", alignItems: "center" }}
          >
            <StrumMark stroke="D" size={14} color={strumOn ? colors.accentSoft : colors.meta} />
            <StrumMark stroke="U" size={14} color={strumOn ? colors.accentSoft : colors.meta} />
          </Pressable>
        )}
        <Pressable
          onPress={() => setTempoOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t("playback.tempoA11y", { bpm })}
          style={{ height: 32, paddingHorizontal: 9, borderRadius: 10, borderWidth: 1, borderColor: colors.borderDrag, justifyContent: "center" }}
        >
          <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.ink3 }}>{bpm} ▾</Text>
        </Pressable>
        <Pressable
          onPress={() => setPlaybackSettings({ loop: !settings.loop })}
          accessibilityRole="switch"
          accessibilityState={{ checked: settings.loop }}
          accessibilityLabel={t("playback.loop")}
          style={{ width: 32, height: 32, borderRadius: 10, borderWidth: 1, borderColor: settings.loop ? colors.accent : colors.borderDrag, backgroundColor: settings.loop ? "rgba(194,94,68,0.15)" : "transparent", alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name="repeat" size={16} color={settings.loop ? colors.accentSoft : colors.meta} />
        </Pressable>
      </View>
      <TempoSheet visible={tempoOpen} onClose={() => setTempoOpen(false)} songBpm={songBpm} />
    </>
  );
}

const LENGTHS = [2, 4, 8] as const;

function TempoSheet({ visible, onClose, songBpm }: { visible: boolean; onClose: () => void; songBpm: number }) {
  const { t } = useTranslation();
  const { settings } = usePlayback();
  const bpm = settings.bpm ?? songBpm;
  const step = (d: number) => setPlaybackSettings({ bpm: Math.max(40, Math.min(240, bpm + d)) });
  const btn = { width: 52, height: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, alignItems: "center" as const, justifyContent: "center" as const };
  return (
    <AppModal visible={visible} onClose={onClose} title={t("playback.tempoTitle")}>
      <View style={{ gap: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Pressable onPress={() => step(-2)} onLongPress={() => step(-10)} accessibilityLabel={t("playback.slower")} style={btn}>
            <Text style={{ fontSize: 22, color: colors.ink2 }}>−</Text>
          </Pressable>
          <View style={{ flex: 1, alignItems: "center" }}>
            <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 32, color: colors.ink }}>{bpm}</Text>
            <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta }}>BPM</Text>
          </View>
          <Pressable onPress={() => step(2)} onLongPress={() => step(10)} accessibilityLabel={t("playback.faster")} style={btn}>
            <Text style={{ fontSize: 22, color: colors.ink2 }}>+</Text>
          </Pressable>
        </View>
        {settings.bpm !== null && settings.bpm !== songBpm && (
          <Pressable onPress={() => setPlaybackSettings({ bpm: null })} style={{ alignSelf: "center" }}>
            <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: colors.accentSoft }}>{t("playback.useSongBpm", { bpm: songBpm })}</Text>
          </Pressable>
        )}
        <View style={{ gap: 8 }}>
          <Text style={{ fontFamily: fonts.mono, fontSize: 11, letterSpacing: 1, color: colors.meta }}>{t("playback.chordLength")}</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {LENGTHS.map((b) => {
              const on = settings.beatsPerChord === b;
              return (
                <Pressable
                  key={b}
                  onPress={() => setPlaybackSettings({ beatsPerChord: b })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={{ flex: 1, height: 44, borderRadius: 10, borderWidth: 1, borderColor: on ? colors.accent : colors.borderStrong, backgroundColor: on ? colors.surfaceActive : "transparent", alignItems: "center", justifyContent: "center" }}
                >
                  <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: on ? colors.ink : colors.ink3 }}>{t(`playback.length.${b}`)}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.meta }}>{t("playback.appliesNext")}</Text>
        </View>
      </View>
    </AppModal>
  );
}
