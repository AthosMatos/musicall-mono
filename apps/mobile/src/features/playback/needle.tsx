/**
 * The orange playhead: glides linearly from x0 to x1 over `ms` (the time left
 * in the step). Key it by the playing step so each step starts a new glide.
 */
import { useEffect } from "react";
import { View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

export const NEEDLE_COLOR = "#ee5b36";

export function Needle({ x0, x1, y, h, ms }: { x0: number; x1: number; y: number; h: number; ms: number }) {
  const x = useSharedValue(x0);
  useEffect(() => {
    x.value = x0;
    x.value = withTiming(Math.max(x0, x1), { duration: Math.max(0, ms), easing: Easing.linear });
  }, [x0, x1, ms, x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: -1,
          top: y - 3,
          width: 2,
          height: h + 6,
          borderRadius: 1,
          backgroundColor: NEEDLE_COLOR,
          boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 8, spreadDistance: 0, color: "rgba(238,91,54,0.8)" }],
        },
        style,
      ]}
    >
      <View style={{ position: "absolute", left: -4, top: -5, width: 10, height: 10, borderRadius: 5, backgroundColor: NEEDLE_COLOR }} />
    </Animated.View>
  );
}
