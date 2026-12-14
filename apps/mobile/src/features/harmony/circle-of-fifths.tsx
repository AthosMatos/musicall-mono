/** Circle of fifths and the key-confidence ring of the Raio-X screen. */
import { keyLabel } from "@/features/harmony/text";
import { circleOfFifths, type CircleChord, type Key } from "@/music/theory";
import { colors, fonts } from "@/theme";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

/** Ring filled to `value` (0–1) with the percentage in the middle. */
export function ConfidenceRing({ value, size = 54, label }: { value: number; size?: number; label: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  const stroke = 6;
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  const c = size / 2;
  return (
    <View accessible accessibilityLabel={label} style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={c} cy={c} r={r} stroke={colors.borderStrong} strokeWidth={stroke} fill="none" />
        {pct > 0 && (
          <Circle
            cx={c}
            cy={c}
            r={r}
            stroke={colors.accent}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${(len * pct) / 100} ${len}`}
            transform={`rotate(-90 ${c} ${c})`}
          />
        )}
      </Svg>
      <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 12, color: colors.ink }}>{pct}%</Text>
    </View>
  );
}

function chipStyle(ch: CircleChord) {
  if (ch.inProgression) return { color: colors.onAccent, backgroundColor: colors.accent, borderColor: "transparent" };
  if (ch.inKey) return { color: colors.ink, backgroundColor: "transparent", borderColor: "#4a3b2e" };
  return { color: colors.faint, backgroundColor: "transparent", borderColor: "transparent" };
}

/**
 * Majors on the outer ring, relative minors inside. Chords of the key are outlined, chords of the
 * progression filled, and a soft spot marks where the key sits.
 */
export function CircleOfFifths({ keyObj, chords, size = 154 }: { keyObj: Key; chords: string[]; size?: number }) {
  const { t } = useTranslation();
  const entries = circleOfFifths(keyObj, chords);
  const s = size / 154;
  const mid = size / 2;
  const angle = (i: number) => ((-90 + i * 30) * Math.PI) / 180;
  const keyIndex = entries.findIndex((e) => e.major.tonic || e.minor.tonic);
  const spot = 62 * s;

  const all = entries.flatMap((e) => [e.major, e.minor]);
  const inProg = all.filter((x) => x.inProgression).map((x) => x.name);
  const inKey = all.filter((x) => x.inKey && !x.inProgression).map((x) => x.name);
  const a11y = [
    t("harmony.circle.a11y", { key: keyLabel(keyObj) }),
    inProg.length ? t("harmony.circle.inProgression", { chords: inProg.join(", ") }) : "",
    inKey.length ? t("harmony.circle.inKey", { chords: inKey.join(", ") }) : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <View accessible accessibilityLabel={a11y} style={{ width: size, height: size }}>
      <View
        style={{
          position: "absolute",
          left: mid - 65 * s,
          top: mid - 65 * s,
          width: 130 * s,
          height: 130 * s,
          borderRadius: 65 * s,
          borderWidth: 1,
          borderColor: colors.borderStrong,
        }}
      />
      {keyIndex >= 0 && (
        <View
          style={{
            position: "absolute",
            left: mid + 52 * s * Math.cos(angle(keyIndex)) - spot / 2,
            top: mid + 52 * s * Math.sin(angle(keyIndex)) - spot / 2,
            width: spot,
            height: spot,
            borderRadius: spot / 2,
            backgroundColor: "rgba(194,94,68,0.12)",
          }}
        />
      )}
      {entries.flatMap((e) =>
        (
          [
            [e.major, 65, 11],
            [e.minor, 40, 9],
          ] as const
        ).map(([ch, radius, fontSize]) => {
          const st = chipStyle(ch);
          return (
            <View
              key={`${e.index}-${ch.name}`}
              style={{
                position: "absolute",
                left: mid + radius * s * Math.cos(angle(e.index)) - 13,
                top: mid + radius * s * Math.sin(angle(e.index)) - 9,
                width: 26,
                height: 18,
                borderRadius: 9,
                borderWidth: 1,
                borderColor: ch.tonic && !ch.inProgression ? colors.accent : st.borderColor,
                backgroundColor: st.backgroundColor,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text numberOfLines={1} style={{ fontFamily: fonts.monoSemiBold, fontSize, color: st.color }}>
                {ch.name}
              </Text>
            </View>
          );
        }),
      )}
    </View>
  );
}
