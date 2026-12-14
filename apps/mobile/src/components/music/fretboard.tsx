/**
 * Guitar neck in the standard chord-chart orientation: strings are horizontal
 * rows (high e on top, low E at the bottom), frets run left → right, the nut
 * (or capo) is the thick bar after the open-string column.
 *
 * Used by the chord finder (tappable), chord detail/preview (read-only) and
 * the tab builder. Every dot can carry a note name; the root gets the amber
 * colour, a barre is drawn as one rounded bar across the strings it covers.
 */
import { colors, fonts } from "@/theme";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

export interface FretMark {
  /** Text inside the dot (usually the sounding note). */
  label?: string;
  root?: boolean;
}

export interface FretboardProps {
  /** Per string, low E (0) → high e (5): -1 muted, 0 open, n fretted. */
  frets: number[];
  barre?: { fret: number; from: number } | null;
  /** First fret column drawn (1 = right after the nut). */
  startFret?: number;
  fretCount?: number;
  /** String names, low → high (e.g. E A D G B e). */
  stringNames: string[];
  /** Note label/root flag for a sounding position; return null for none. */
  markAt?: (string: number, fret: number) => FretMark | null;
  onTapCell?: (string: number, fret: number) => void;
  onTapOpen?: (string: number) => void;
  /** Highlight a single position (tab builder: the last note written). */
  flash?: { s: number; f: number } | null;
  rowHeight?: number;
  /** Draws the nut in the accent colour and labels it, when a capo is on. */
  capoLabel?: string | null;
  fretNumbers?: boolean;
}

const ROOT = colors.amber;
const NOTE = colors.accentSoft;
const BARRE = colors.accent;

export function Fretboard({
  frets,
  barre,
  startFret = 1,
  fretCount = 5,
  stringNames,
  markAt,
  onTapCell,
  onTapOpen,
  flash,
  rowHeight = 48,
  capoLabel,
  fretNumbers = true,
}: FretboardProps) {
  const { t } = useTranslation();
  const dot = Math.round(rowHeight * 0.66);
  const nutWidth = startFret === 1 ? 6 : 2;
  const columns = Array.from({ length: fretCount }, (_, i) => startFret + i);
  const effective = (s: number) =>
    frets[s] !== -1 && barre && s >= barre.from && frets[s] < barre.fret ? barre.fret : frets[s];

  return (
    <View>
      {[5, 4, 3, 2, 1, 0].map((s) => {
        const f = effective(s);
        const open = f === 0;
        const muted = f === -1;
        const openMark = open ? markAt?.(s, 0) : null;
        const thickness = 1 + (5 - s) * 0.5;
        return (
          <View key={s} style={{ flexDirection: "row" }}>
            <Pressable
              disabled={!onTapOpen}
              onPress={() => onTapOpen?.(s)}
              accessibilityLabel={t("chordTools.fretboard.stringState", { n: 6 - s, state: t(muted ? "chordTools.fretboard.muted" : open ? "chordTools.fretboard.open" : "chordTools.fretboard.fretted") })}
              style={{
                width: 52,
                height: rowHeight,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
                borderRightWidth: nutWidth,
                borderRightColor: capoLabel ? colors.accent : startFret === 1 ? colors.lyric : "#5a4d3e",
              }}
            >
              <Text style={{ width: 14, fontFamily: fonts.mono, fontSize: 10, color: colors.meta }}>
                {stringNames[s]}
              </Text>
              <View
                style={{
                  width: dot - 4,
                  height: dot - 4,
                  borderRadius: dot,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: open ? 1.5 : 0,
                  borderColor: ROOT,
                  backgroundColor: open && openMark?.root ? ROOT : "transparent",
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.monoSemiBold,
                    fontSize: 10,
                    color: muted ? colors.highlight : open && openMark?.root ? colors.onAccent : "#f2c06c",
                  }}
                >
                  {muted ? "X" : open ? (openMark?.label ?? "") : ""}
                </Text>
              </View>
            </Pressable>
            <View style={{ flex: 1, flexDirection: "row", backgroundColor: "#221b13" }}>
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: rowHeight / 2 - thickness / 2,
                  height: thickness,
                  backgroundColor: colors.ink3,
                }}
              />
              {columns.map((k) => {
                const on = f === k;
                const mark = on ? markAt?.(s, k) : null;
                const inBar = !!barre && s >= barre.from && k === barre.fret;
                const top = s === 5;
                const bottom = !!barre && s === barre.from;
                const isFlash = flash?.s === s && flash?.f === k;
                return (
                  <Pressable
                    key={k}
                    disabled={!onTapCell}
                    onPress={() => onTapCell?.(s, k)}
                    accessibilityLabel={t("chordTools.fretboard.cell", { string: 6 - s, fret: k })}
                    style={{
                      flex: 1,
                      height: rowHeight,
                      borderRightWidth: 2,
                      borderRightColor: "#5a4d3e",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {inBar ? (
                      <View
                        style={{
                          width: dot,
                          height: top && bottom ? dot : top || bottom ? rowHeight - (rowHeight - dot) / 2 : rowHeight,
                          marginTop: top && !bottom ? (rowHeight - dot) / 2 : 0,
                          marginBottom: bottom && !top ? (rowHeight - dot) / 2 : 0,
                          alignSelf: top && !bottom ? "flex-end" : bottom && !top ? "flex-start" : "center",
                          borderTopLeftRadius: top ? dot / 2 : 0,
                          borderTopRightRadius: top ? dot / 2 : 0,
                          borderBottomLeftRadius: bottom ? dot / 2 : 0,
                          borderBottomRightRadius: bottom ? dot / 2 : 0,
                          backgroundColor: BARRE,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {on && mark?.label ? (
                          <View
                            style={{
                              width: dot - 6,
                              height: dot - 6,
                              borderRadius: dot,
                              backgroundColor: mark.root ? ROOT : "transparent",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 10, color: mark.root ? colors.onAccent : colors.ink }}>
                              {mark.label}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    ) : on || isFlash ? (
                      <View
                        style={{
                          width: dot,
                          height: dot,
                          borderRadius: dot,
                          backgroundColor: mark?.root ? ROOT : NOTE,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text style={{ fontFamily: fonts.monoSemiBold, fontSize: 11, color: colors.onAccent }}>
                          {mark?.label ?? (isFlash ? String(k) : "")}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
      {fretNumbers && (
        <View style={{ flexDirection: "row", paddingTop: 6 }}>
          <Text style={{ width: 52, textAlign: "center", fontFamily: fonts.mono, fontSize: 10, color: capoLabel ? colors.accentSoft : colors.meta }}>
            {capoLabel ?? ""}
          </Text>
          {columns.map((k) => (
            <Text key={k} style={{ flex: 1, textAlign: "center", fontFamily: fonts.mono, fontSize: 11, color: colors.meta }}>
              {k}
              {[3, 5, 7, 9, 15, 17].includes(k) ? " •" : k === 12 ? " ••" : ""}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}
