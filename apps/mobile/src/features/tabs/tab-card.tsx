/**
 * One tab in the Tab screen: name + capo badge, the 0–10 "play with capo"
 * picker (display only — the stored tab is never rewritten) and the tab as a
 * grid, fret numbers in ink and the sounding note small in amber. v1 free
 * text that can't be read as a tab is shown as-is in a monospace box.
 */
import { tuningName } from "@/i18n/labels";
import { CapoPicker } from "@/components/music/part-bar";
import type { Tuning } from "@/music/notes";
import { adaptTab, type TabData } from "@/music/tab";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { Needle } from "@/features/playback/needle";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { Press } from "@/components/ui/press";
import { capoMessage, capoText, openNotesHighFirst, tabColors, tabGrid, type TabSource } from "./tab-utils";

const ROW = 30;

export function TabGrid({
  data,
  tuning,
  capo,
  showNotes,
  playing,
}: {
  data: TabData;
  tuning: Tuning;
  capo: number;
  showNotes: boolean;
  /** The column (event index) sounding now, if this tab is playing. */
  playing?: { event: number; key: string; remaining: number } | null;
}) {
  const { t } = useTranslation();
  const { columns } = tabGrid(data, capo, tuning, showNotes);
  const cols = useRef<{ x: number; w: number }[]>([]);
  const scroll = useRef<ScrollView>(null);
  const scrollX = useRef(0);
  const viewW = useRef(0);
  const box = playing ? cols.current[playing.event] : undefined;
  // Keep the playing column in view.
  useEffect(() => {
    if (!box) return;
    if (box.x < scrollX.current || box.x + box.w > scrollX.current + viewW.current - 24)
      scroll.current?.scrollTo({ x: Math.max(0, box.x - 40), animated: true });
  }, [box]);
  const openNames = openNotesHighFirst(tuning, capo);

  if (columns.length === 0) {
    return <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.faint, paddingVertical: 12, paddingHorizontal: 4 }}>{t("tabTools.card.empty")}</Text>;
  }

  return (
    <View style={{ flexDirection: "row" }}>
      <View accessibilityLabel={t("tabTools.card.openStrings", { capo: capoText(capo), notes: openNames.join(", ") })} style={{ paddingRight: 6, paddingLeft: 2, borderRightWidth: 2, borderRightColor: tabColors.wire }}>
        {openNames.map((n, i) => (
          <Text key={i} style={{ height: ROW, lineHeight: ROW, fontFamily: fonts.mono, fontSize: 13, color: colors.meta, textAlign: "right" }}>
            {n}
          </Text>
        ))}
      </View>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        onScroll={(e) => (scrollX.current = e.nativeEvent.contentOffset.x)}
        scrollEventThrottle={32}
        onLayout={(e) => (viewW.current = e.nativeEvent.layout.width)}
      >
        <View style={{ flexGrow: 1, flexDirection: "row" }}>
          {[0, 1, 2, 3, 4, 5].map((r) => (
            <View
              key={r}
              pointerEvents="none"
              style={{ position: "absolute", left: 0, right: 0, top: r * ROW + ROW / 2, height: 1, backgroundColor: tabColors.string }}
            />
          ))}
          {columns.map((col, ci) =>
            col.bar ? (
              <View key={col.key} style={{ width: 2, marginHorizontal: 4, height: ROW * 6, backgroundColor: tabColors.wire }} />
            ) : (
              <View
                key={col.key}
                onLayout={(e) => (cols.current[ci] = { x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width })}
                style={{ flexGrow: 1, minWidth: col.minWidth, backgroundColor: playing?.event === ci ? "rgba(238,91,54,0.12)" : "transparent" }}
              >
                {col.cells.map((c, r) => (
                  <View key={r} style={{ height: ROW, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 1 }}>
                    {c && (
                      <>
                        <Text
                          style={{
                            fontFamily: fonts.monoSemiBold,
                            fontSize: 14,
                            color: c.below ? colors.highlight : playing?.event === ci ? colors.bg : colors.ink,
                            backgroundColor: playing?.event === ci ? colors.ink : colors.surface,
                            borderRadius: 3,
                            paddingHorizontal: 1,
                          }}
                        >
                          {c.fret}
                        </Text>
                        {showNotes && (
                          <Text
                            style={{
                              fontFamily: fonts.mono,
                              fontSize: 9,
                              color: tabColors.noteAmber,
                              backgroundColor: colors.surface,
                              alignSelf: "flex-start",
                              marginTop: 3,
                            }}
                          >
                            {c.note}
                          </Text>
                        )}
                      </>
                    )}
                  </View>
                ))}
              </View>
            )
          )}
          {playing && box && <Needle key={playing.key} x0={box.x} x1={box.x + box.w} y={0} h={ROW * 6} ms={playing.remaining * 1000} />}
        </View>
      </ScrollView>
    </View>
  );
}

function CapoBadge({ capo }: { capo: number }) {
  const on = capo > 0;
  const fg = on ? tabColors.capoInk : colors.meta;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 26,
        paddingHorizontal: 9,
        borderRadius: 13,
        borderWidth: 1,
        borderColor: on ? colors.accent : colors.borderStrong,
        backgroundColor: on ? tabColors.capoBg : "transparent",
      }}
    >
      <View style={{ width: 4, height: 14, borderRadius: 2, backgroundColor: fg }} />
      <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 12, color: fg }}>{capoText(capo)}</Text>
    </View>
  );
}

function SmallButton({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 14,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: primary ? colors.accent : colors.borderStrong,
        backgroundColor: primary ? colors.surfaceActive : colors.surfaceAlt,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 13, color: primary ? colors.accentSoft : colors.ink3 }}>{label}</Text>
    </Press>
  );
}

export function TabCard({
  label,
  content,
  source,
  tuning,
  capo,
  onCapo,
  showNotes,
  onEditNeck,
  onEditText,
  onMenu,
  playing,
  isPlaying,
  onPlay,
}: {
  label: string;
  content: string;
  source: TabSource;
  tuning: Tuning;
  /** Display capo for this card. */
  capo: number;
  onCapo: (fret: number) => void;
  showNotes: boolean;
  onEditNeck: () => void;
  onEditText: () => void;
  onMenu: () => void;
  playing?: { event: number; key: string; remaining: number } | null;
  /** This card was started on its own ▶. */
  isPlaying?: boolean;
  onPlay?: () => void;
}) {
  const { t } = useTranslation();
  const data = source.kind === "text" ? null : source.data;
  const written = data?.writtenCapo ?? 0;
  const adapted = data ? adaptTab(data, capo) : null;
  const msg = adapted ? capoMessage(capo, written, adapted.below, adapted.shift) : null;
  const otherTuning = data && data.tuningId !== tuning.id;

  return (
    <Press
      onLongPress={onMenu}
      delayLongPress={450}
      accessible={false}
      style={{
        marginHorizontal: 12,
        marginTop: 10,
        paddingVertical: 12,
        paddingHorizontal: 10,
        borderRadius: 12,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: playing ? colors.accent : colors.border,
        boxShadow: playing ? [{ offsetX: 0, offsetY: 0, blurRadius: 16, spreadDistance: 0, color: "rgba(242,88,49,0.16)", inset: true }] : undefined,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 4, paddingBottom: 8 }}>
        {data && onPlay && (
          <Press
            onPress={onPlay}
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? t("playback.pauseSection", { name: label }) : t("playback.playTab", { name: label })}
            hitSlop={6}
            style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: isPlaying ? colors.accent : colors.surfaceActive, borderWidth: isPlaying ? 0 : 1, borderColor: colors.borderDrag }}
          >
            <Ionicons name={isPlaying ? "pause" : "play"} size={12} color={isPlaying ? colors.onAccent : colors.ink2} />
          </Press>
        )}
        <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.mono, fontSize: 11, color: colors.meta, letterSpacing: 1, textTransform: "uppercase" }}>
          {label}
        </Text>
        {data && <CapoBadge capo={capo} />}
        <Press
          onPress={onMenu}
          accessibilityRole="button"
          accessibilityLabel={t("tabTools.card.options", { label })}
          hitSlop={6}
          style={{ width: 36, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ fontSize: 16, color: colors.ink3 }}>⋯</Text>
        </Press>
      </View>

      {data && msg ? (
        <>
          <View style={{ paddingHorizontal: 4 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingBottom: 6 }}>
              <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{t("tabTools.card.playWithCapo")}</Text>
              <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>
                {written > 0 ? t("tabTools.card.writtenWithCapo", { n: written }) : t("tabTools.card.writtenNoCapo")}
              </Text>
            </View>
            <CapoPicker value={capo} written={written} onChange={onCapo} />
            <Text
              accessibilityLiveRegion="polite"
              style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: msg.warn ? colors.highlight : colors.meta, paddingTop: 8, paddingBottom: 12 }}
            >
              {msg.text}
            </Text>
          </View>
          <TabGrid data={data} tuning={tuning} capo={capo} showNotes={showNotes} playing={playing} />
          {otherTuning && (
            <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta, paddingTop: 8, paddingHorizontal: 4 }}>
              {t("tabTools.card.otherTuning", { tuning: tuningName(tuning) })}
            </Text>
          )}
          <View style={{ flexDirection: "row", gap: 8, paddingTop: 12, paddingHorizontal: 4 }}>
            <SmallButton label={t("tabTools.card.editNeck")} onPress={onEditNeck} primary />
            {source.kind === "parsed" && <SmallButton label={t("tabTools.card.editText")} onPress={onEditText} />}
          </View>
        </>
      ) : (
        <View style={{ paddingHorizontal: 4, gap: 10 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.bgDeep }}
            contentContainerStyle={{ padding: 10 }}
          >
            <Text selectable style={{ fontFamily: fonts.mono, fontSize: 13, lineHeight: 19, color: colors.lyric }}>
              {content.trim() ? content : t("tabTools.card.emptyText")}
            </Text>
          </ScrollView>
          <Text style={{ fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>{t("tabTools.card.freeText")}</Text>
          <View style={{ flexDirection: "row" }}>
            <SmallButton label={t("tabTools.card.editText")} onPress={onEditText} primary />
          </View>
        </View>
      )}
    </Press>
  );
}
