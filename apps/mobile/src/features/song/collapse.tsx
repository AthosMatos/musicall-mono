/**
 * The song screen's header below the title (tuning chip, tabs, a tab's own tools) slides away
 * as the tab's content scrolls down, by the same amount, and comes back on any scroll up.
 *
 * The song screen owns `shift` and draws the header as a layer over the tab content; each tab
 * starts its scroll content `top` lower and drives `shift` with useCollapse().onScroll.
 */
import { createContext, useContext } from "react";
import { type SharedValue, useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";

interface Collapse {
  /** How far the header is pushed up (0 = fully shown). */
  shift: SharedValue<number>;
  /** Height of the song's header layer. */
  top: number;
}

export const CollapseContext = createContext<Collapse | null>(null);

/**
 * For a tab's scroll view: `paddingTop` to start below the header, and `onScroll` to push it.
 * `extra` is the height of the tab's own tools drawn right under the song header (they hide too).
 * `y` follows the scroll offset (read it from JS when needed).
 */
export function useCollapse(extra = 0) {
  const ctx = useContext(CollapseContext);
  const fallback = useSharedValue(0);
  return useCollapseWith(ctx?.shift ?? fallback, ctx?.top ?? 0, extra);
}

/** Same as useCollapse, for the screen that owns `shift` (outside the context). */
export function useCollapseWith(shift: SharedValue<number>, top: number, extra = 0) {
  const max = top + extra;
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(
    {
      onScroll: (e) => {
        const ny = e.contentOffset.y;
        const dy = ny - y.value;
        y.value = ny;
        shift.value = ny <= 0 ? 0 : Math.min(max, Math.max(0, shift.value + dy));
      },
    },
    [max],
  );
  return { onScroll, paddingTop: top, shift, max, y };
}
