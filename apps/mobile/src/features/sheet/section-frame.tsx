/**
 * The border of a section's card, drawn as a clipped layer so stanzas of the same section
 * (a block with no [tag] after a tagged one) read as one card: parts that join run the frame
 * past the joining edge, where it is clipped away, leaving only the side lines.
 */
import type { SectionType } from "@/music/markup";
import { StyleSheet, View } from "react-native";
import { sectionFrame } from "./sheet-theme";

const W = 1.5;
const R = 12;
const OVER = 24;

export function SectionFrame({ type, top, bottom, color }: { type: SectionType; top: boolean; bottom: boolean; color?: string }) {
  const f = sectionFrame(type);
  if (f.sides === "none" && !f.tint) return null;
  const sides = f.sides === "all" ? W : 0;
  const tb = f.sides === "none" ? 0 : W;
  const line = {
    position: "absolute" as const,
    left: 0,
    right: 0,
    top: top ? 0 : -OVER,
    bottom: bottom ? 0 : -OVER,
    borderStyle: f.style,
    borderColor: color ?? f.color,
    borderLeftWidth: sides,
    borderRightWidth: sides,
    borderTopWidth: tb,
    borderBottomWidth: tb,
    borderRadius: f.sides === "all" ? R : 0,
  };
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      <View style={[line, { backgroundColor: f.tint ?? "transparent" }]} />
      {f.double && <View style={[line, { left: 3, right: 3, top: line.top + 3, bottom: line.bottom + 3, borderStyle: "solid", borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: 1, borderBottomWidth: 1, borderRadius: R - 3, opacity: 0.7 }]} />}
    </View>
  );
}
