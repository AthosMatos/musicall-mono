/**
 * Motion presets for the whole app: short ease-out timings with no
 * overshoot. Avoid `.springify()` / `withSpring` — springs read as bouncy.
 */
import { Easing, FadeIn, FadeInDown, FadeOut, SlideInDown, SlideInUp } from "react-native-reanimated";

export const EASE_OUT = Easing.out(Easing.cubic);

/** For withTiming on shared values. */
export const MOTION = {
  fast: { duration: 140, easing: EASE_OUT },
  base: { duration: 200, easing: EASE_OUT },
  slow: { duration: 260, easing: EASE_OUT },
} as const;

/** Popovers, menus, callouts, previews: a quick fade. */
export const popIn = FadeIn.duration(150).easing(EASE_OUT);
export const popOut = FadeOut.duration(110);

/** Bottom sheets and the tab bar. */
export const sheetIn = SlideInDown.duration(240).easing(EASE_OUT);
export const riseIn = FadeInDown.duration(220).easing(EASE_OUT);

/** Toasts dropping from the top. */
export const dropIn = SlideInUp.duration(220).easing(EASE_OUT);
