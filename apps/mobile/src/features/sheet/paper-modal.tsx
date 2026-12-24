/**
 * The black-and-white stage sheet exactly as it prints, in a modal opened from
 * the song's menu. The layout engine (music/sheetLayout.ts) picks paper
 * orientation, columns and the biggest font that fits; the same positioned
 * items become the SVG shown here and the HTML printed to PDF, so preview and
 * PDF cannot drift apart. The actions float over the paper as icons.
 */
import AppModal from "@/components/ui/modal";
import { Song, updateSong, useRealm } from "@/db";
import { sectionName } from "@/i18n/labels";
import { downloadPdf, sharePdf } from "@/media/save-pdf";
import { parseSheet } from "@/music/markup";
import { normalizeSheetCfg, type SheetCfg, type SheetResult, type SheetWarning, solveSheet } from "@/music/sheetLayout";
import { renderSheetHtml, renderSheetSvg } from "@/music/sheetSvg";
import { colors, fonts } from "@/theme";
import { MOTION } from "@/theme/motion";
import { Ionicons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";

const MM_TO_PT = 72 / 25.4;

export function PaperModal({
  song,
  text,
  partName,
  tuningLabel,
  visible,
  onClose,
}: {
  song: Song;
  text: string;
  /** Named on the sheet and the file when it isn't the main part. */
  partName: string | null;
  tuningLabel: string;
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (visible) setFull(false);
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => (full ? setFull(false) : onClose())} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Pressable onPress={onClose} accessibilityLabel={t("sheet.paper.close")} style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(8,6,4,0.72)" }]} />
        {visible && <Paper song={song} text={text} partName={partName} tuningLabel={tuningLabel} full={full} onFull={setFull} />}
      </GestureHandlerRootView>
    </Modal>
  );
}

function Paper({ song, text, partName, tuningLabel, full, onFull }: { song: Song; text: string; partName: string | null; tuningLabel: string; full: boolean; onFull: (full: boolean) => void }) {
  const { t } = useTranslation();
  const realm = useRealm();
  const insets = useSafeAreaInsets();
  const { width: windowW } = useWindowDimensions();
  const cfg = useMemo(() => {
    try {
      return normalizeSheetCfg(song.sheetCfg ? JSON.parse(song.sheetCfg) : null);
    } catch {
      return normalizeSheetCfg(null);
    }
  }, [song.sheetCfg]);
  const [result, setResult] = useState<SheetResult | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The action making its PDF, if any.
  const [busy, setBusy] = useState<"download" | "share" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const title = partName ? t("sheet.paper.fileWithPart", { title: song.title, part: partName }) : song.title;

  // Solving runs dozens of layouts; give the screen a frame to paint first.
  // Section names, the tuning box and the warnings are worded in the app language.
  useEffect(() => {
    setResult(null);
    const warningText = (w: SheetWarning) =>
      w.kind === "sheets" ? t("sheet.paper.warning.sheets", { count: w.sheets }) : t(`sheet.paper.warning.${w.kind}`);
    const id = setTimeout(() => {
      setResult(solveSheet(parseSheet(text), { title, tuningLabel, tuningKey: t("sheet.paper.tuningKey"), labelOf: sectionName, warningText, cfg }));
    }, 30);
    return () => clearTimeout(id);
  }, [text, title, tuningLabel, cfg, t]);

  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(null), 3500);
    return () => clearTimeout(id);
  }, [note]);

  function saveCfg(patch: Partial<SheetCfg>) {
    updateSong(realm, song.id, { sheetCfg: JSON.stringify({ ...cfg, ...patch }) });
  }

  /** Prints the sheet to a PDF named after the song and hands it to `then`. */
  async function withPdf(action: "download" | "share", then: (file: File) => Promise<void>) {
    if (!result || busy) return;
    setBusy(action);
    try {
      const { uri } = await Print.printToFileAsync({
        html: renderSheetHtml(result),
        width: Math.round(result.paper.W * MM_TO_PT),
        height: Math.round(result.paper.H * MM_TO_PT),
      });
      const safe = title.replace(/[\\/:*?"<>|]+/g, " ").trim() || t("sheet.paper.fileFallback");
      const target = new File(Paths.cache, `${safe}.pdf`);
      if (target.exists) target.delete();
      new File(uri).copy(target);
      await then(target);
    } catch {
      Alert.alert("PDF", t("sheet.paper.pdfError"));
    } finally {
      setBusy(null);
    }
  }
  const share = () => withPdf("share", (file) => sharePdf(file, title));
  const download = () =>
    withPdf("download", async (file) => {
      const folder = await downloadPdf(file, title);
      if (folder) setNote(t("sheet.paper.savedTo", { folder }));
    });

  // The box: 80% of the screen, or all of it.
  const grown = useSharedValue(full ? 1 : 0);
  useEffect(() => {
    grown.value = withTiming(full ? 1 : 0, MOTION.slow);
  }, [full, grown]);
  const boxStyle = useAnimatedStyle(() => ({
    left: `${10 * (1 - grown.value)}%`,
    right: `${10 * (1 - grown.value)}%`,
    top: `${10 * (1 - grown.value)}%`,
    bottom: `${10 * (1 - grown.value)}%`,
    borderRadius: 18 * (1 - grown.value),
  }));

  // Pinch: the page follows the fingers scaled, then is laid out at its new size so it is sharp.
  const [zoom, setZoom] = useState(1);
  const pinch = useSharedValue(1);
  const across = useRef<ScrollView>(null);
  const down = useRef<ScrollView>(null);
  const at = useRef({ x: 0, y: 0 });
  useEffect(() => setZoom(1), [full]);
  function settle(scale: number, fx: number, fy: number) {
    const next = Math.max(1, Math.min(4, zoom * scale));
    const ratio = next / zoom;
    pinch.value = 1;
    setZoom(next);
    // Keep what is under the fingers under them.
    const x = Math.max(0, (at.current.x + fx) * ratio - fx);
    const y = Math.max(0, (at.current.y + fy) * ratio - fy);
    requestAnimationFrame(() => {
      across.current?.scrollTo({ x, animated: false });
      down.current?.scrollTo({ y, animated: false });
    });
  }
  const pinchGesture = Gesture.Pinch()
    .onUpdate((e) => {
      pinch.value = e.scale;
    })
    .onEnd((e) => {
      scheduleOnRN(settle, e.scale, e.focalX, e.focalY);
    });
  const pinchStyle = useAnimatedStyle(() => ({ transform: [{ scale: pinch.value }] }));

  const boxW = full ? windowW : windowW * 0.8;
  const pageW = boxW * zoom;
  const iconsTop = full ? insets.top + 8 : 10;
  const icons: { id: string; icon: keyof typeof Ionicons.glyphMap; label: string; on: () => void; needsPdf?: boolean }[] = [
    { id: "settings", icon: "options-outline", label: t("sheet.paper.settingsTitle"), on: () => setSettingsOpen(true) },
    { id: "full", icon: full ? "contract-outline" : "expand-outline", label: full ? t("sheet.paper.exitFullscreen") : t("sheet.paper.fullscreen"), on: () => onFull(!full) },
    { id: "download", icon: "download-outline", label: t("sheet.paper.download"), on: () => void download(), needsPdf: true },
    { id: "share", icon: "share-social-outline", label: t("sheet.paper.share"), on: () => void share(), needsPdf: true },
  ];

  return (
    <>
      {/* The clock is white; on full-screen paper it has to be dark. */}
      {full && <StatusBar style="dark" />}
      <Animated.View style={[{ position: "absolute", overflow: "hidden", backgroundColor: "#fff" }, boxStyle]}>
        {!text.trim() ? (
          <Text style={{ padding: 24, paddingTop: iconsTop + 60, fontFamily: fonts.ui, fontSize: 14, color: "#444" }}>{t("sheet.paper.empty")}</Text>
        ) : !result ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: iconsTop + 90 }} />
        ) : (
          <GestureDetector gesture={pinchGesture}>
            <ScrollView ref={down} scrollEventThrottle={32} onScroll={(e) => (at.current.y = e.nativeEvent.contentOffset.y)} contentContainerStyle={{ paddingTop: iconsTop + 42, paddingBottom: 16 + (full ? insets.bottom : 0) }}>
              <ScrollView ref={across} horizontal scrollEnabled={zoom > 1} showsHorizontalScrollIndicator={zoom > 1} scrollEventThrottle={32} onScroll={(e) => (at.current.x = e.nativeEvent.contentOffset.x)}>
                <Animated.View style={pinchStyle}>
                  {result.warnings.length > 0 && <Text style={{ width: boxW, paddingHorizontal: 16, paddingBottom: 6, fontFamily: fonts.ui, fontSize: 12, color: "#8a5a00" }}>{result.warnings.join(" · ")}</Text>}
                  {Array.from({ length: result.pages }, (_, i) => (
                    <View key={i} style={{ width: pageW, height: (pageW * result.paper.H) / result.paper.W, borderTopWidth: i ? 1 : 0, borderTopColor: "#ccc" }}>
                      <SvgXml xml={renderSheetSvg(result, i)} width="100%" height="100%" />
                    </View>
                  ))}
                </Animated.View>
              </ScrollView>
            </ScrollView>
          </GestureDetector>
        )}

        <View pointerEvents="box-none" style={{ position: "absolute", top: iconsTop, right: full ? 14 : 10, flexDirection: "row", gap: 8 }}>
          {icons.map((b) => {
            const off = !!b.needsPdf && (!result || busy !== null);
            return (
              <Pressable key={b.id} onPress={b.on} disabled={off} hitSlop={4} accessibilityRole="button" accessibilityLabel={b.label} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(23,20,15,0.82)", alignItems: "center", justifyContent: "center" }}>
                {busy === b.id ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name={b.icon} size={20} color={off ? "rgba(255,255,255,0.5)" : "#fff"} />}
              </Pressable>
            );
          })}
        </View>
        {note && (
          <View pointerEvents="none" style={{ position: "absolute", left: 16, right: 16, bottom: 16 + (full ? insets.bottom : 0), alignItems: "center" }}>
            <Text numberOfLines={2} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, overflow: "hidden", backgroundColor: "rgba(23,20,15,0.92)", fontFamily: fonts.ui, fontSize: 13, color: "#fff", textAlign: "center" }}>{note}</Text>
          </View>
        )}
      </Animated.View>

        <AppModal visible={settingsOpen} onClose={() => setSettingsOpen(false)} title={t("sheet.paper.settingsTitle")}>
        <View style={{ gap: 14 }}>
          <Row label={t("sheet.paper.paperLabel")} options={[{ id: "a4", label: t("sheet.paper.a4") }, { id: "letter", label: t("sheet.paper.letter") }]} value={cfg.paper} onChange={(v) => saveCfg({ paper: v as SheetCfg["paper"] })} />
          <Row label={t("sheet.paper.orientation")} options={[{ id: "auto", label: t("sheet.paper.autoOption") }, { id: "portrait", label: t("sheet.paper.portrait") }, { id: "landscape", label: t("sheet.paper.landscape") }]} value={cfg.ori} onChange={(v) => saveCfg({ ori: v as SheetCfg["ori"] })} />
          <Row label={t("sheet.paper.columns")} options={[{ id: "0", label: t("sheet.paper.autoOption") }, ...[1, 2, 3, 4].map((n) => ({ id: String(n), label: String(n) }))]} value={String(cfg.cols)} onChange={(v) => saveCfg({ cols: Number(v) as SheetCfg["cols"] })} />
          <Row label={t("sheet.paper.sheetsLabel")} options={[{ id: "1", label: "1" }, { id: "2", label: "2" }]} value={String(cfg.pages)} onChange={(v) => saveCfg({ pages: Number(v) as SheetCfg["pages"] })} />
          <Stepper label={t("sheet.paper.margin")} value={`${cfg.margin} mm`} onMinus={() => saveCfg({ margin: Math.max(4, cfg.margin - 2) })} onPlus={() => saveCfg({ margin: Math.min(30, cfg.margin + 2) })} />
          <Stepper
            label={t("sheet.paper.font")}
            value={cfg.size == null ? t("sheet.paper.auto") : `${cfg.size} pt`}
            onMinus={() => saveCfg({ size: Math.max(8, (cfg.size ?? Math.round(result?.size ?? 20)) - 2) })}
            onPlus={() => saveCfg({ size: Math.min(120, (cfg.size ?? Math.round(result?.size ?? 20)) + 2) })}
            onReset={cfg.size != null ? () => saveCfg({ size: null }) : undefined}
          />
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta }}>{t("sheet.paper.settingsHint")}</Text>
        </View>
      </AppModal>
    </>
  );
}

function Row({ label, options, value, onChange }: { label: string; options: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta }}>{label}</Text>
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        {options.map((o) => {
          const on = o.id === value;
          return (
            <Pressable key={o.id} onPress={() => onChange(o.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={{ height: 36, minWidth: 44, paddingHorizontal: 12, borderRadius: 9, borderWidth: 1, borderColor: on ? colors.accent : colors.borderStrong, backgroundColor: on ? colors.surfaceActive : "transparent", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.ui, fontSize: 13, color: on ? colors.ink : colors.ink3 }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Stepper({ label, value, onMinus, onPlus, onReset }: { label: string; value: string; onMinus: () => void; onPlus: () => void; onReset?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>{label}</Text>
      {onReset && (
        <Pressable onPress={onReset} style={[btn, { height: 36 }]}>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.ink3 }}>{t("sheet.paper.auto")}</Text>
        </Pressable>
      )}
      <Pressable onPress={onMinus} accessibilityLabel={t("sheet.paper.decrease", { label })} style={[btn, { width: 40, height: 36 }]}>
        <Text style={{ color: colors.ink3, fontSize: 16 }}>−</Text>
      </Pressable>
      <Text style={{ width: 64, textAlign: "center", fontFamily: fonts.mono, fontSize: 13, color: colors.ink }}>{value}</Text>
      <Pressable onPress={onPlus} accessibilityLabel={t("sheet.paper.increase", { label })} style={[btn, { width: 40, height: 36 }]}>
        <Text style={{ color: colors.ink3, fontSize: 16 }}>+</Text>
      </Pressable>
    </View>
  );
}

const btn = { height: 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface, alignItems: "center" as const, justifyContent: "center" as const };
