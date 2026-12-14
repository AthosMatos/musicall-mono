/**
 * Keyboard tracking for content inside a native `Modal`.
 *
 * react-native-keyboard-controller does not see the keyboard inside a separate
 * Android modal window, so this listens to React Native's own Keyboard events
 * and works out how much of the modal window the keyboard covers:
 *  - On Android the reported height leaves out the navigation bar the keyboard
 *    sits on, so that is added back.
 *  - If the modal window stops short of the screen bottom, that part is not
 *    the window's to clear.
 *  - Some Android versions shrink the window for the keyboard; whatever the
 *    system already moved out of the way is not lifted again.
 * The window is measured with `onWindowLayout` on a view that fills it.
 */
import { useEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, type LayoutChangeEvent, Platform } from "react-native";
import { type SharedValue, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MOTION } from "@/theme/motion";

export interface ModalKeyboard {
  /** How many px of the modal window, from its bottom edge, the keyboard covers (animated). */
  overlap: SharedValue<number>;
  /** The modal window's current height (0 until measured). */
  windowHeight: SharedValue<number>;
  /** Whether the keyboard is up. */
  open: boolean;
  /** Bumps on every keyboard show, including focus moving to another field. */
  shows: number;
  /** Attach to a view that fills the modal window. */
  onWindowLayout: (e: LayoutChangeEvent) => void;
}

export function useModalKeyboard(active: boolean): ModalKeyboard {
  const insets = useSafeAreaInsets();
  const overlap = useSharedValue(0);
  const windowHeight = useSharedValue(0);
  const fullHeight = useRef(0);
  const [kbHeight, setKbHeight] = useState(0);
  const [shows, setShows] = useState(0);
  const [height, setHeight] = useState(0);

  useEffect(() => {
    if (!active) {
      setKbHeight(0);
      return;
    }
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const onShow = Keyboard.addListener(showEvent, (e) => {
      setKbHeight(e.endCoordinates.height);
      setShows((n) => n + 1);
    });
    const onHide = Keyboard.addListener(hideEvent, () => setKbHeight(0));
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, [active]);

  // Keyboard reach measured from the bottom of the screen.
  const reach = kbHeight > 0 ? kbHeight + (Platform.OS === "android" ? insets.bottom : 0) : 0;
  // Screen below the modal window (e.g. a navigation bar it doesn't draw under).
  const below = fullHeight.current > 0 ? Math.max(0, Dimensions.get("screen").height - fullHeight.current) : 0;
  // Part of the keyboard the window already made room for (Android adjustResize).
  const shrunk = Math.max(0, fullHeight.current - height);
  const target = reach > 0 ? Math.max(0, reach - below - shrunk) : 0;

  useEffect(() => {
    overlap.value = withTiming(target, MOTION.base);
  }, [target, overlap]);

  function onWindowLayout(e: LayoutChangeEvent) {
    const h = e.nativeEvent.layout.height;
    if (kbHeight === 0 || fullHeight.current === 0) fullHeight.current = Math.max(fullHeight.current, h);
    windowHeight.value = h;
    setHeight(h);
  }

  return { overlap, windowHeight, open: kbHeight > 0, shows, onWindowLayout };
}
