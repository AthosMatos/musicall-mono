/** Strumming patterns as arrows, and the strip that lights the current stroke while playing. */
import { colors, fonts } from "@/theme";
import { Text, View } from "react-native";
import { useStrumPosition } from "./hooks";

export const STRONG = "#f2c06c";
const MARK: Record<string, { glyph: string; color: string }> = {
  D: { glyph: "↓", color: colors.ink },
  A: { glyph: "↓", color: STRONG },
  U: { glyph: "↑", color: colors.ink },
  X: { glyph: "×", color: colors.accentSoft },
  ".": { glyph: "·", color: colors.faint },
};

export function StrumMark({ stroke, size = 15, color }: { stroke: string; size?: number; color?: string }) {
  const m = MARK[stroke] ?? MARK["."];
  return <Text style={{ width: size * 0.85, textAlign: "center", fontFamily: fonts.monoSemiBold, fontSize: size, lineHeight: size * 1.3, color: color ?? m.color }}>{m.glyph}</Text>;
}

export function StrumMarks({ pattern, size }: { pattern: string; size?: number }) {
  return (
    <View style={{ flexDirection: "row" }}>
      {[...pattern].map((c, i) => (
        <StrumMark key={i} stroke={c} size={size} />
      ))}
    </View>
  );
}

/** Above the transport bar while a pattern plays, so the user can strum along. */
export function StrumLane({ idPrefix, bottom }: { idPrefix: string; bottom: number }) {
  const at = useStrumPosition(idPrefix);
  if (!at) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 12, right: 12, bottom, height: 44, borderRadius: 14, backgroundColor: "#241e16", borderWidth: 1, borderColor: colors.borderDrag, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 7 }}>
      {[...at.pattern].map((c, i) => (
        <View key={i} style={{ flex: 1, height: 30, borderRadius: 7, alignItems: "center", justifyContent: "center", backgroundColor: i === at.slot ? STRONG : "transparent" }}>
          <StrumMark stroke={c} size={16} color={i === at.slot ? colors.bg : undefined} />
        </View>
      ))}
    </View>
  );
}
