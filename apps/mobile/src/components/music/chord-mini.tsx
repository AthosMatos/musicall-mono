/**
 * Small chord box in the standard orientation (strings as rows, high e on
 * top, frets left → right) for chips, lists and pickers. Barres draw as one
 * bar; chords up the neck show their starting fret (e.g. "5ª") on the left.
 */
import { colors, fonts } from "@/theme";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

export interface MiniShape {
  frets: number[];
  barre?: { fret: number; from: number; to?: number } | null;
  baseFret?: number;
}

export function ChordMini({
  shape,
  fretWidth = 8,
  stringGap = 5,
  dot = 6,
  color = colors.accentSoft,
}: {
  shape: MiniShape;
  fretWidth?: number;
  stringGap?: number;
  dot?: number;
  color?: string;
}) {
  const { t } = useTranslation();
  const fretted = shape.frets.filter((f) => f > 0);
  const max = fretted.length ? Math.max(...fretted) : 0;
  const base = shape.baseFret ?? (max > 4 ? (shape.barre?.fret ?? Math.min(...fretted)) : 1);
  const width = fretWidth * 4;
  const height = stringGap * 5 + 1;
  const lines = [0, 1, 2, 3, 4, 5];

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
      {base > 1 && (
        <Text style={{ fontFamily: fonts.mono, fontSize: 8, color: colors.meta }}>{t("chordTools.mini.baseFret", { n: base })}</Text>
      )}
      <View
        style={{
          width,
          height,
          borderLeftWidth: base > 1 ? 1 : 2,
          borderLeftColor: base > 1 ? colors.faint : colors.ink3,
        }}
      >
        {lines.map((i) => (
          <View
            key={`s${i}`}
            style={{ position: "absolute", left: 0, right: 0, top: i * stringGap, height: 1, backgroundColor: colors.faint }}
          />
        ))}
        {[1, 2, 3, 4].map((i) => (
          <View
            key={`f${i}`}
            style={{ position: "absolute", top: 0, bottom: 0, left: i * fretWidth - 1, width: 1, backgroundColor: colors.faint }}
          />
        ))}
        {shape.barre && (
          <View
            style={{
              position: "absolute",
              left: (shape.barre.fret - base + 0.5) * fretWidth - dot / 2,
              top: (5 - (shape.barre.to ?? 5)) * stringGap - dot / 2,
              width: dot,
              height: ((shape.barre.to ?? 5) - shape.barre.from) * stringGap + dot,
              borderRadius: dot / 2,
              backgroundColor: color,
            }}
          />
        )}
        {shape.frets.map((f, s) => {
          if (f <= 0) return null;
          if (shape.barre && s >= shape.barre.from && s <= (shape.barre.to ?? 5) && f === shape.barre.fret) return null;
          return (
            <View
              key={`d${s}`}
              style={{
                position: "absolute",
                left: (f - base + 0.5) * fretWidth - dot / 2,
                top: (5 - s) * stringGap - dot / 2,
                width: dot,
                height: dot,
                borderRadius: dot / 2,
                backgroundColor: color,
              }}
            />
          );
        })}
      </View>
    </View>
  );
}
