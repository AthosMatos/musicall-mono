/** Building blocks shared by the Harmonia screens. */
import { setPreviewSound, useProfile, useRealm } from "@/db";
import { CHORD_COLOR } from "@/features/sheet/sheet-theme";
import { INSTRUMENTS, playChords } from "@/media/preview-sound";
import { type HarmonicFunction, type Key, keyLabelPt, keyName } from "@/music/theory";
import { colors, fonts } from "@/theme";
import { router } from "expo-router";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ScrollView, type StyleProp, Text, type TextStyle, View, type ViewStyle } from "react-native";
import { Press } from "@/components/ui/press";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export { CHORD_COLOR };

export const AMBER_LIGHT = "#f2c06c";
export const AMBER_BORDER = "#4a3b22";
export const AMBER_BG = "rgba(207,155,63,0.12)";
export const SELECTED_BG = "#2c241a";

/** repouso / afastamento / tensão / emprestado. */
export const FUNCTION_COLOR: Record<HarmonicFunction, string> = {
  T: colors.success,
  SD: colors.amber,
  D: colors.accentSoft,
  borrowed: "#a58fd0",
};

/** "Sol maior (G)". */
export function keyDisplay(key: Key): string {
  return `${keyLabelPt(key)} (${keyName(key)})`;
}

/** Fire-and-forget chord preview. */
export function playPreview(chords: string[], instrument: string): void {
  void playChords(chords, instrument).catch(() => undefined);
}

export function Label({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ fontFamily: fonts.mono, fontSize: 11, color: colors.meta, textTransform: "uppercase", letterSpacing: 1 }, style]}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingVertical: 12, paddingHorizontal: 14 }, style]}>
      {children}
    </View>
  );
}

export function ScreenTitle({ title, right }: { title: string; right?: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
      <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontFamily: fonts.uiSemiBold, fontSize: 20, color: colors.ink }}>
        {title}
      </Text>
      {right ? (
        <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.ui, fontSize: 11, color: colors.meta }}>
          {right}
        </Text>
      ) : null}
    </View>
  );
}

/** Rounded chip, filled when active (feelings, sounds, sections). */
export function Pill({
  label,
  active,
  onPress,
  height = 34,
  role = "button",
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  height?: number;
  role?: "button" | "radio";
}) {
  return (
    <Press
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={role === "radio" ? { checked: active } : { selected: active }}
      style={({ pressed }) => ({
        height,
        paddingHorizontal: height >= 34 ? 12 : 11,
        borderRadius: height / 2,
        borderWidth: 1,
        borderColor: active ? colors.accent : colors.borderStrong,
        backgroundColor: active ? SELECTED_BG : colors.surface,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Text numberOfLines={1} style={{ fontFamily: fonts.uiSemiBold, fontSize: height >= 34 ? 13 : 12, color: active ? colors.ink : colors.ink3 }}>
        {label}
      </Text>
    </Press>
  );
}

/**
 * Lays items out in equal-width rows: up to 4 in one row, 5–8 split over two rows, then rows of 4.
 */
export function Grid<T>({ items, gap = 8, renderItem }: { items: T[]; gap?: number; renderItem: (item: T, index: number) => ReactNode }) {
  const n = items.length;
  if (!n) return null;
  const cols = n <= 4 ? n : n <= 8 ? Math.ceil(n / 2) : 4;
  const starts: number[] = [];
  for (let i = 0; i < n; i += cols) starts.push(i);
  return (
    <View style={{ gap }}>
      {starts.map((start) => (
        <View key={start} style={{ flexDirection: "row", gap }}>
          {Array.from({ length: cols }, (_, k) => {
            const i = start + k;
            return (
              <View key={k} style={{ flex: 1 }}>
                {i < n ? renderItem(items[i], i) : null}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** "Som" chips: saves the preview sound preference and plays `chords` with it. */
export function SoundRow({ chords, onPicked }: { chords: string[]; onPicked?: (label: string) => void }) {
  const realm = useRealm();
  const current = useProfile()?.previewSound || "acoustic";
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginRight: -16, flexGrow: 0 }}
      contentContainerStyle={{ alignItems: "center", gap: 6, paddingRight: 16 }}
      accessibilityRole="radiogroup"
      accessibilityLabel="Som da prévia"
    >
      <Label style={{ paddingRight: 2 }}>som</Label>
      {INSTRUMENTS.map((inst) => (
        <Pill
          key={inst.id}
          label={inst.label}
          active={inst.id === current}
          height={32}
          role="radio"
          onPress={() => {
            setPreviewSound(realm, inst.id);
            playPreview(chords, inst.id);
            onPicked?.(inst.label);
          }}
        />
      ))}
    </ScrollView>
  );
}

// ─── Toast ──────────────────────────────────────────────────────────────────

export interface ToastState {
  text: string;
  undo?: () => void;
}

export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.undo ? 6000 : 3500);
    return () => clearTimeout(id);
  }, [toast]);
  const show = useCallback((text: string, undo?: () => void) => setToast({ text, undo }), []);
  const hide = useCallback(() => setToast(null), []);
  return { toast, show, hide };
}

export function Toast({ toast, onHide }: { toast: ToastState | null; onHide: () => void }) {
  const { bottom } = useSafeAreaInsets();
  if (!toast) return null;
  return (
    <Animated.View
      entering={FadeInDown.duration(180)}
      exiting={FadeOut.duration(140)}
      accessibilityLiveRegion="polite"
      style={{
        position: "absolute",
        left: 16,
        right: 16,
        bottom: bottom + 16,
        minHeight: 50,
        borderRadius: 14,
        backgroundColor: "#2c2620",
        borderWidth: 1,
        borderColor: "#3a3229",
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingLeft: 14,
        paddingRight: toast.undo ? 6 : 14,
        boxShadow: "0px 12px 26px rgba(0,0,0,0.55)",
      }}
    >
      <Text style={{ flex: 1, fontFamily: fonts.ui, fontSize: 13, lineHeight: 18, color: colors.ink, paddingVertical: 8 }}>{toast.text}</Text>
      {toast.undo ? (
        <Press
          onPress={() => {
            toast.undo?.();
            onHide();
          }}
          accessibilityRole="button"
          style={{ height: 36, paddingHorizontal: 12, justifyContent: "center" }}
        >
          <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 13, color: AMBER_LIGHT }}>Desfazer</Text>
        </Press>
      ) : null}
    </Animated.View>
  );
}

// ─── Empty state ────────────────────────────────────────────────────────────

/** Shown when the section has no chords: how to add them on the Sheet. */
export function EmptyHarmony({ songId, name }: { songId: string; name: string }) {
  return (
    <View style={{ gap: 12, paddingTop: 4 }}>
      <Card style={{ gap: 10, paddingVertical: 16 }}>
        <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 16, color: colors.ink }}>
          {name ? `${name} ainda não tem acordes` : "Esta música ainda não tem acordes"}
        </Text>
        <Text style={{ fontFamily: fonts.ui, fontSize: 13, lineHeight: 19, color: colors.ink2 }}>
          A Harmonia lê os acordes escritos na Folha. Para colocar um, abra a Folha, segure uma palavra e toque em{" "}
          <Text style={{ fontFamily: fonts.uiSemiBold, color: colors.ink }}>Acorde</Text>: ele fica em azul, sobre a sílaba.
        </Text>
        <Text style={{ fontFamily: fonts.ui, fontSize: 13, lineHeight: 19, color: colors.ink2 }}>
          Se preferir digitar, use “Editar letra como texto” e escreva o acorde entre colchetes duplos antes da sílaba, como{" "}
          <Text style={{ fontFamily: fonts.monoSemiBold, color: CHORD_COLOR }}>[[Am]]</Text>.
        </Text>
        <Text style={{ fontFamily: fonts.ui, fontSize: 12, lineHeight: 17, color: colors.meta }}>
          Depois volte aqui para ver o tom, a função de cada acorde e ideias para mudar a sensação.
        </Text>
      </Card>
      <Press
        onPress={() => router.dismissTo(`/song/${songId}`)}
        accessibilityRole="button"
        style={({ pressed }) => ({
          height: 48,
          borderRadius: 12,
          backgroundColor: colors.accent,
          alignItems: "center",
          justifyContent: "center",
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Text style={{ fontFamily: fonts.uiSemiBold, fontSize: 14, color: colors.onAccent }}>Abrir a Folha</Text>
      </Press>
    </View>
  );
}
