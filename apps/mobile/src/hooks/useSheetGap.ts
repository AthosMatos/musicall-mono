/**
 * The space around a floating bottom sheet, from the device itself: the bottom
 * safe area (home indicator / navigation bar) below it, and half of that on
 * each side. A device that reports none still gets a small gap.
 */
import { useSafeAreaInsets } from "react-native-safe-area-context";

const MIN_BOTTOM = 16;

export function useSheetGap() {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, MIN_BOTTOM);
  const side = bottom / 2;
  // Left and right insets are only there in landscape (the notch).
  return { bottom, side, left: side + insets.left, right: side + insets.right };
}

/** How far the sheet's bottom edge sits from the window's, `overlap` being the keyboard's reach. */
export function sheetLift(gap: { bottom: number; side: number }, overlap: number): number {
  "worklet";
  // Above the keyboard the smaller gap is enough.
  return overlap > 0 ? Math.max(gap.bottom, overlap + gap.side) : gap.bottom;
}
