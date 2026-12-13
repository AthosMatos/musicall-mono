/**
 * "Papel": the black-and-white stage sheet exactly as it prints. The layout
 * engine (music/sheetLayout.ts) picks paper orientation, columns and the
 * biggest font that fits; the same positioned items become the SVG shown here
 * and the HTML printed to PDF, so preview and PDF cannot drift apart.
 */
import AppModal from "@/components/ui/modal";
import { Song, updateSong, useRealm } from "@/db";
import { parseSheet } from "@/music/markup";
import { normalizeSheetCfg, type SheetCfg, type SheetResult, solveSheet } from "@/music/sheetLayout";
import { renderSheetHtml, renderSheetSvg } from "@/music/sheetSvg";
import { colors, fonts } from "@/theme";
import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { SvgXml } from "react-native-svg";

const MM_TO_PT = 72 / 25.4;

export function PaperView({ song, text, tuningLabel }: { song: Song; text: string; tuningLabel: string }) {
  const realm = useRealm();
  const { width } = useWindowDimensions();
  const cfg = useMemo(() => {
    try {
      return normalizeSheetCfg(song.sheetCfg ? JSON.parse(song.sheetCfg) : null);
    } catch {
      return normalizeSheetCfg(null);
    }
  }, [song.sheetCfg]);
  const [result, setResult] = useState<SheetResult | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Solving runs dozens of layouts; give the screen a frame to paint first.
  useEffect(() => {
    setResult(null);
    const id = setTimeout(() => {
      setResult(solveSheet(parseSheet(text), { title: song.title, tuningLabel, cfg }));
    }, 30);
    return () => clearTimeout(id);
  }, [text, song.title, tuningLabel, cfg]);

  function saveCfg(patch: Partial<SheetCfg>) {
    updateSong(realm, song.id, { sheetCfg: JSON.stringify({ ...cfg, ...patch }) });
  }

  async function exportPdf() {
    if (!result || exporting) return;
    setExporting(true);
    try {
      const { uri } = await Print.printToFileAsync({
        html: renderSheetHtml(result),
        width: Math.round(result.paper.W * MM_TO_PT),
        height: Math.round(result.paper.H * MM_TO_PT),
      });
      const safe = song.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "musica";
      const target = new File(Paths.cache, `${safe}.pdf`);
      if (target.exists) target.delete();
      new File(uri).copy(target);
      await Sharing.shareAsync(target.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: song.title });
    } catch {
      Alert.alert("PDF", "Não foi possível gerar o PDF.");
    } finally {
      setExporting(false);
    }
  }

  if (!text.trim()) {
    return <Text style={{ padding: 24, fontFamily: fonts.mono, fontSize: 13, color: colors.meta }}>Escreva a letra para ver a folha.</Text>;
  }

  const pageWidth = width - 32;
  const info = result
    ? `${result.paper.name === "a4" ? "A4" : "Carta"} · ${result.orientation === "portrait" ? "retrato" : "paisagem"} · ${result.cols} col · ${Math.round(result.size)} pt${result.pages > 1 ? ` · ${result.pages} folhas` : ""}`
    : "calculando…";

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
        <Text style={{ flex: 1, fontFamily: fonts.mono, fontSize: 11, color: colors.meta }} numberOfLines={1}>{info}</Text>
        <Pressable onPress={() => setSettingsOpen(true)} style={btn}>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.ink3 }}>Ajustes</Text>
        </Pressable>
        <Pressable onPress={() => void exportPdf()} disabled={!result || exporting} style={[btn, { backgroundColor: colors.accent, borderColor: colors.accent, opacity: result && !exporting ? 1 : 0.6 }]}>
          <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 12, color: colors.onAccent }}>{exporting ? "Gerando…" : "PDF"}</Text>
        </Pressable>
      </View>
      {result && result.warnings.length > 0 && (
        <Text style={{ paddingHorizontal: 16, paddingBottom: 6, fontFamily: fonts.ui, fontSize: 12, color: colors.amber }}>{result.warnings.join(" · ")}</Text>
      )}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }}>
        {!result ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
        ) : (
          Array.from({ length: result.pages }, (_, i) => (
            <View key={i} style={{ width: pageWidth, height: (pageWidth * result.paper.H) / result.paper.W, backgroundColor: "#fff", borderRadius: 4, overflow: "hidden" }}>
              <SvgXml xml={renderSheetSvg(result, i)} width="100%" height="100%" />
            </View>
          ))
        )}
      </ScrollView>

      <AppModal visible={settingsOpen} onClose={() => setSettingsOpen(false)}>
        <View style={{ gap: 14 }}>
          <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 17, color: colors.ink }}>Ajustes da folha</Text>
          <Row label="Papel" options={[{ id: "a4", label: "A4" }, { id: "letter", label: "Carta" }]} value={cfg.paper} onChange={(v) => saveCfg({ paper: v as SheetCfg["paper"] })} />
          <Row label="Orientação" options={[{ id: "auto", label: "Auto" }, { id: "portrait", label: "Retrato" }, { id: "landscape", label: "Paisagem" }]} value={cfg.ori} onChange={(v) => saveCfg({ ori: v as SheetCfg["ori"] })} />
          <Row label="Colunas" options={[{ id: "0", label: "Auto" }, ...[1, 2, 3, 4].map((n) => ({ id: String(n), label: String(n) }))]} value={String(cfg.cols)} onChange={(v) => saveCfg({ cols: Number(v) as SheetCfg["cols"] })} />
          <Row label="Folhas" options={[{ id: "1", label: "1" }, { id: "2", label: "2" }]} value={String(cfg.pages)} onChange={(v) => saveCfg({ pages: Number(v) as SheetCfg["pages"] })} />
          <Stepper label="Margem" value={`${cfg.margin} mm`} onMinus={() => saveCfg({ margin: Math.max(4, cfg.margin - 2) })} onPlus={() => saveCfg({ margin: Math.min(30, cfg.margin + 2) })} />
          <Stepper
            label="Fonte"
            value={cfg.size == null ? "auto" : `${cfg.size} pt`}
            onMinus={() => saveCfg({ size: Math.max(8, (cfg.size ?? Math.round(result?.size ?? 20)) - 2) })}
            onPlus={() => saveCfg({ size: Math.min(120, (cfg.size ?? Math.round(result?.size ?? 20)) + 2) })}
            onReset={cfg.size != null ? () => saveCfg({ size: null }) : undefined}
          />
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.meta }}>Cada música guarda os próprios ajustes. Abaixo de 16 pt a folha avisa que a fonte está pequena para o palco.</Text>
        </View>
      </AppModal>
    </View>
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
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 13, color: colors.ink3 }}>{label}</Text>
      {onReset && (
        <Pressable onPress={onReset} style={[btn, { height: 36 }]}>
          <Text style={{ fontFamily: fonts.ui, fontSize: 12, color: colors.ink3 }}>auto</Text>
        </Pressable>
      )}
      <Pressable onPress={onMinus} accessibilityLabel={`Diminuir ${label}`} style={[btn, { width: 40, height: 36 }]}>
        <Text style={{ color: colors.ink3, fontSize: 16 }}>−</Text>
      </Pressable>
      <Text style={{ width: 64, textAlign: "center", fontFamily: fonts.mono, fontSize: 13, color: colors.ink }}>{value}</Text>
      <Pressable onPress={onPlus} accessibilityLabel={`Aumentar ${label}`} style={[btn, { width: 40, height: 36 }]}>
        <Text style={{ color: colors.ink3, fontSize: 16 }}>+</Text>
      </Pressable>
    </View>
  );
}

const btn = { height: 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface, alignItems: "center" as const, justifyContent: "center" as const };
